const db = require('./database');
const openAIService = require('./openai');

/**
 * AI-Powered Trading Automation Service
 * Analyzes market data, makes trading decisions, and executes trades with balance verification
 */

class AITradingService {
  constructor() {
    this.isRunning = false;
    this.accountId = 1; // Default account
    this.defaultSymbol = 'ethusdt';
    
    // Smart trigger settings (optimized for 1-minute timeframe)
    this.lastPrice = null;
    this.lastAnalysisTime = null;
    this.lastAnalysisPrice = null;
    this.priceChangeThreshold = 0.008; // 0.8% price change triggers analysis (more sensitive for 1min)
    this.urgentPriceThreshold = 0.02; // 2% urgent change triggers immediately (faster for 1min)
    this.minTimeBetweenAnalysis = 1 * 60 * 1000; // Minimum 1 minute between analyses (match timeframe)
    this.maxTimeBetweenAnalysis = 5 * 60 * 1000; // Maximum 5 minutes without analysis (faster for 1min)
    this.volatilityThreshold = 0.02; // 2% change = high volatility (more sensitive)
    
    // Timeframe tracking
    this.primaryTimeframe = '1min'; // Main timeframe for analysis (FAST TRADING)
    this.lastCandleTimestamp = null; // Track last 1-min candle
    this.candleCloseBuffer = 5 * 1000; // 5 seconds buffer after candle close (faster for 1min)
    
    // Multi-timeframe settings
    this.useMultiTimeframe = true; // Analyze multiple timeframes
    this.timeframes = ['1min', '5min', '15min']; // Timeframes to analyze
    
    // Money Management Settings (configurable)
    this.maxRiskPerTrade = 0.03; // 3% max risk per trade
    this.conservativeRisk = 0.02; // 2% default risk
    this.minTradeAmount = 10; // Minimum $10 USD per trade
    this.maxPositionSize = 0.25; // Never use more than 25% of portfolio
    
    // Tracking
    this.pendingTriggers = new Map(); // Track trigger prices from signals
    this.priceHistory = []; // Track recent prices for volatility calculation
    this.consecutiveHolds = 0; // Track consecutive hold signals
    
    console.log('🤖 AI Trading Service initialized (Event-Driven Mode)');
    console.log(`💰 Money Management: Max ${(this.maxRiskPerTrade * 100).toFixed(1)}% risk, Max ${(this.maxPositionSize * 100).toFixed(0)}% position size`);
  }

  /**
   * Get current account balance (USDT)
   */
  getCurrentBalance() {
    const account = db.prepare('SELECT current_balance FROM accounts WHERE id = ?').get(this.accountId);
    return account ? account.current_balance : 0;
  }

  /**
   * Get current crypto holdings
   */
  getHoldings(symbol) {
    const position = db.prepare(
      'SELECT * FROM portfolio WHERE account_id = ? AND symbol = ?'
    ).get(this.accountId, symbol.toUpperCase());
    
    return position ? {
      amount: position.total_amount,
      averagePrice: position.average_price,
      currentValue: position.current_value
    } : { amount: 0, averagePrice: 0, currentValue: 0 };
  }

  /**
   * Verify if balance is sufficient for a trade
   */
  verifyBalance(tradeType, amount, price) {
    const totalCost = amount * price;
    
    if (tradeType === 'buy') {
      const currentBalance = this.getCurrentBalance();
      if (currentBalance < totalCost) {
        return {
          valid: false,
          reason: `Insufficient balance. Need: $${totalCost.toFixed(2)}, Have: $${currentBalance.toFixed(2)}`
        };
      }
    } else if (tradeType === 'sell') {
      const holdings = this.getHoldings(this.defaultSymbol.replace('usdt', ''));
      if (holdings.amount < amount) {
        return {
          valid: false,
          reason: `Insufficient holdings. Need: ${amount}, Have: ${holdings.amount}`
        };
      }
    }
    
    return { valid: true };
  }

  /**
   * Calculate safe position size based on money management rules
   */
  calculatePositionSize(balance, currentPrice, action, confidence) {
    if (action === 'sell') {
      // For sell: can only sell what we have
      const holdings = this.getHoldings(this.defaultSymbol.replace('usdt', ''));
      return Math.max(0, holdings.amount * confidence); // Sell proportional to confidence
    }
    
    // For buy: calculate based on risk management
    let riskPercent = this.conservativeRisk;
    
    // Adjust risk based on confidence
    if (confidence >= 0.8) {
      riskPercent = this.maxRiskPerTrade; // High confidence = max risk
    } else if (confidence >= 0.6) {
      riskPercent = (this.conservativeRisk + this.maxRiskPerTrade) / 2; // Medium = average
    } else {
      riskPercent = this.conservativeRisk * 0.75; // Low confidence = 75% of conservative
    }
    
    // Calculate position size
    const riskAmount = balance * riskPercent;
    const maxPositionValue = balance * this.maxPositionSize;
    
    // Choose the smaller of risk amount or max position
    const positionValue = Math.min(riskAmount, maxPositionValue);
    
    // Convert to ETH amount
    const ethAmount = positionValue / currentPrice;
    
    // Ensure minimum trade size
    if (positionValue < this.minTradeAmount) {
      return 0; // Too small to trade
    }
    
    // Round to reasonable precision (4 decimals for ETH)
    return Math.floor(ethAmount * 10000) / 10000;
  }

  /**
   * Analyze 15-minute candlestick data with AI
   */
  async analyzeMarketData(candlestickData, currentPrice) {
    try {
      console.log('📊 Analyzing market data with AI...');
      
      // Get current balances for context
      const balance = this.getCurrentBalance();
      const holdings = this.getHoldings(this.defaultSymbol.replace('usdt', ''));
      const totalPortfolioValue = balance + (holdings.amount * currentPrice);
      
      // Calculate safe position sizes for reference
      const safeAmountLow = this.calculatePositionSize(balance, currentPrice, 'buy', 0.5);
      const safeAmountMedium = this.calculatePositionSize(balance, currentPrice, 'buy', 0.7);
      const safeAmountHigh = this.calculatePositionSize(balance, currentPrice, 'buy', 0.85);
      
      // Prepare analysis prompt
      const systemPrompt = `You are a cryptocurrency trading AI with STRICT MONEY MANAGEMENT rules.

Your response MUST be in this EXACT JSON format (no additional text):
{
  "action": "buy" | "sell" | "hold",
  "confidence": 0.0-1.0,
  "triggerPrice": number,
  "targetPrice": number,
  "stopLoss": number,
  "suggestedAmount": number,
  "reasoning": "explanation"
}

CRITICAL MONEY MANAGEMENT RULES:
- NEVER risk more than 3% of portfolio per trade
- Use position sizing based on confidence level
- Current Portfolio: $${totalPortfolioValue.toFixed(2)} (${balance.toFixed(2)} USDT + ${holdings.amount.toFixed(4)} ETH)
- Current holdings: ${holdings.amount.toFixed(4)} ETH

POSITION SIZE GUIDANCE (based on confidence):
- Low confidence (50-65%): ${safeAmountLow.toFixed(4)} ETH (~1.5-2% risk)
- Medium confidence (65-80%): ${safeAmountMedium.toFixed(4)} ETH (~2.5% risk)
- High confidence (80%+): ${safeAmountHigh.toFixed(4)} ETH (~3% risk)

For SELL orders: Only suggest selling holdings you actually have (max ${holdings.amount.toFixed(4)} ETH)

Guidelines:
- Only recommend "buy" if there's strong upward momentum
- Only recommend "sell" if there's strong downward momentum or profit-taking opportunity
- Recommend "hold" if market is uncertain or sideways
- NEVER suggest buying if balance is insufficient
- Match suggestedAmount to your confidence level using the guidance above`;

      // Simplify candlestick data (last 20 candles)
      const recentData = candlestickData.slice(-20).map(candle => ({
        time: new Date(candle.id * 1000).toISOString(),
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.vol
      }));

      const userPrompt = `Symbol: ${this.defaultSymbol.toUpperCase()}
Current Price: $${currentPrice}
Timeframe: 1 minute (FAST SCALPING)

Recent Candlestick Data (last 20 x 1min candles):
${JSON.stringify(recentData, null, 2)}

Provide your trading recommendation in JSON format.`;

      const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ];

      const aiResponse = await openAIService.chat(messages, { 
        temperature: 0.3,
      });

      if (!aiResponse.success) {
        throw new Error(aiResponse.error);
      }

      // Parse AI recommendation
      let recommendation;
      try {
        // Try to extract JSON from response
        const jsonMatch = aiResponse.message.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          recommendation = JSON.parse(jsonMatch[0]);
        } else {
          throw new Error('No JSON found in response');
        }
      } catch (parseError) {
        console.error('Failed to parse AI response:', aiResponse.message);
        // Default to hold if we can't parse
        recommendation = {
          action: 'hold',
          confidence: 0.5,
          triggerPrice: currentPrice,
          targetPrice: currentPrice * 1.02,
          stopLoss: currentPrice * 0.98,
          suggestedAmount: 0,
          reasoning: 'AI response parsing failed, defaulting to hold'
        };
      }

      // ENFORCE MONEY MANAGEMENT - Recalculate position size to ensure safety
      if (recommendation.action === 'buy' || recommendation.action === 'sell') {
        const safeAmount = this.calculatePositionSize(
          balance, 
          currentPrice, 
          recommendation.action, 
          recommendation.confidence
        );
        
        // Check if AI suggested too much
        if (recommendation.suggestedAmount > safeAmount * 1.2) {
          console.warn(`⚠️ AI suggested ${recommendation.suggestedAmount} ETH, but safe limit is ${safeAmount.toFixed(4)} ETH. Adjusting...`);
          recommendation.suggestedAmount = safeAmount;
        }
        
        // Double-check balance
        if (recommendation.action === 'buy') {
          const requiredUSDT = recommendation.suggestedAmount * currentPrice;
          if (requiredUSDT > balance) {
            console.warn(`⚠️ Insufficient balance. Required: $${requiredUSDT.toFixed(2)}, Available: $${balance.toFixed(2)}`);
            recommendation.suggestedAmount = Math.floor((balance * 0.99) / currentPrice * 10000) / 10000; // Use 99% of balance
          }
        } else if (recommendation.action === 'sell') {
          if (recommendation.suggestedAmount > holdings.amount) {
            console.warn(`⚠️ Cannot sell ${recommendation.suggestedAmount} ETH. Only have ${holdings.amount.toFixed(4)} ETH`);
            recommendation.suggestedAmount = holdings.amount;
          }
        }
      }

      console.log('🎯 AI Recommendation (validated):', recommendation);
      console.log(`💰 Money Management: Risk ~${((recommendation.suggestedAmount * currentPrice / totalPortfolioValue) * 100).toFixed(2)}% of portfolio`);

      return {
        success: true,
        recommendation,
        rawAnalysis: aiResponse.message
      };

    } catch (error) {
      console.error('Error analyzing market data:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Store trading signal in database
   */
  storeSignal(recommendation, currentPrice, marketData) {
    try {
      const symbol = this.defaultSymbol.replace('usdt', '').toUpperCase();
      
      const result = db.prepare(`
        INSERT INTO trading_signals (
          account_id, symbol, signal_type, confidence,
          current_price, trigger_price, target_price, stop_loss,
          suggested_amount, analysis, market_data, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        this.accountId,
        symbol,
        recommendation.action,
        recommendation.confidence,
        currentPrice,
        recommendation.triggerPrice,
        recommendation.targetPrice,
        recommendation.stopLoss,
        recommendation.suggestedAmount,
        recommendation.reasoning,
        JSON.stringify(marketData),
        'pending'
      );

      console.log(`💾 Signal stored: ${recommendation.action.toUpperCase()} at $${currentPrice}`);
      
      return result.lastInsertRowid;
    } catch (error) {
      console.error('Error storing signal:', error);
      return null;
    }
  }

  /**
   * Execute a trading signal
   */
  async executeSignal(signalId, currentPrice) {
    try {
      // Get signal
      const signal = db.prepare('SELECT * FROM trading_signals WHERE id = ?').get(signalId);
      
      if (!signal || signal.status !== 'pending') {
        return {
          success: false,
          error: 'Signal not found or already executed'
        };
      }

      // Check if price matches trigger
      if (signal.trigger_price) {
        const priceDiff = Math.abs(currentPrice - signal.trigger_price) / signal.trigger_price;
        if (priceDiff > 0.01) { // 1% tolerance
          return {
            success: false,
            error: `Price not at trigger level. Current: $${currentPrice}, Trigger: $${signal.trigger_price}`
          };
        }
      }

      // Don't execute hold signals
      if (signal.signal_type === 'hold') {
        db.prepare('UPDATE trading_signals SET status = ? WHERE id = ?').run('cancelled', signalId);
        return {
          success: true,
          message: 'Hold signal - no action taken'
        };
      }

      // Verify balance before executing
      const balanceCheck = this.verifyBalance(
        signal.signal_type,
        signal.suggested_amount,
        currentPrice
      );

      if (!balanceCheck.valid) {
        console.error('❌ Balance verification failed:', balanceCheck.reason);
        db.prepare('UPDATE trading_signals SET status = ?, analysis = ? WHERE id = ?')
          .run('cancelled', balanceCheck.reason, signalId);
        
        return {
          success: false,
          error: balanceCheck.reason
        };
      }

      // Execute the trade
      console.log(`⚡ Executing ${signal.signal_type.toUpperCase()} signal...`);
      
      const total = signal.suggested_amount * currentPrice;
      
      const executeTrade = db.transaction(() => {
        // Insert trade
        const tradeResult = db.prepare(`
          INSERT INTO trades (account_id, symbol, type, amount, price, total, fee, notes, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          this.accountId,
          signal.symbol,
          signal.signal_type,
          signal.suggested_amount,
          currentPrice,
          total,
          0,
          `AI Trading Signal #${signalId}: ${signal.analysis}`,
          'completed'
        );

        const tradeId = tradeResult.lastInsertRowid;

        // Update account balance
        const balanceChange = signal.signal_type === 'buy' ? -total : total;
        db.prepare(`
          UPDATE accounts 
          SET current_balance = current_balance + ?, updated_at = CURRENT_TIMESTAMP 
          WHERE id = ?
        `).run(balanceChange, this.accountId);

        // Update portfolio
        this.updatePortfolio(signal.symbol, signal.signal_type, signal.suggested_amount, currentPrice);

        // Mark signal as executed
        db.prepare(`
          UPDATE trading_signals 
          SET status = ?, executed_trade_id = ?, executed_at = CURRENT_TIMESTAMP 
          WHERE id = ?
        `).run('executed', tradeId, signalId);

        return tradeId;
      });

      const tradeId = executeTrade();

      // Get updated balances
      const newBalance = this.getCurrentBalance();
      const newHoldings = this.getHoldings(signal.symbol);

      console.log(`✅ Trade executed! Trade ID: ${tradeId}`);
      console.log(`💰 New USDT Balance: $${newBalance.toFixed(2)}`);
      console.log(`🪙 New ${signal.symbol} Holdings: ${newHoldings.amount.toFixed(4)}`);

      return {
        success: true,
        tradeId,
        newBalance,
        newHoldings: newHoldings.amount,
        message: `${signal.signal_type.toUpperCase()} executed: ${signal.suggested_amount} ${signal.symbol} @ $${currentPrice}`
      };

    } catch (error) {
      console.error('Error executing signal:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Update portfolio after trade
   */
  updatePortfolio(symbol, type, amount, price) {
    const existing = db.prepare(
      'SELECT * FROM portfolio WHERE account_id = ? AND symbol = ?'
    ).get(this.accountId, symbol);

    if (existing) {
      let newAmount, newAvgPrice;
      
      if (type === 'buy') {
        newAmount = existing.total_amount + amount;
        newAvgPrice = ((existing.total_amount * existing.average_price) + (amount * price)) / newAmount;
      } else {
        newAmount = existing.total_amount - amount;
        newAvgPrice = existing.average_price;
      }

      if (newAmount <= 0) {
        db.prepare('DELETE FROM portfolio WHERE id = ?').run(existing.id);
      } else {
        db.prepare(`
          UPDATE portfolio 
          SET total_amount = ?, average_price = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(newAmount, newAvgPrice, existing.id);
      }
    } else if (type === 'buy') {
      db.prepare(`
        INSERT INTO portfolio (account_id, symbol, total_amount, average_price)
        VALUES (?, ?, ?, ?)
      `).run(this.accountId, symbol, amount, price);
    }
  }

  /**
   * Fetch current market data from HTX API
   */
  async fetchMarketData(symbol) {
    // This will be called from the main server where we have access to market data
    return null;
  }

  /**
   * Main analysis loop - called periodically
   */
  async runAnalysis(candlestickData, currentPrice) {
    try {
      console.log('\n🔄 Starting AI trading analysis...');
      console.log(`⏰ Time: ${new Date().toLocaleString()}`);
      console.log(`💵 Current Balance: $${this.getCurrentBalance().toFixed(2)}`);
      
      const holdings = this.getHoldings(this.defaultSymbol.replace('usdt', ''));
      console.log(`🪙 Current Holdings: ${holdings.amount.toFixed(4)} ETH`);

      // Analyze market with AI
      const analysis = await this.analyzeMarketData(candlestickData, currentPrice);
      
      if (!analysis.success) {
        console.error('❌ Analysis failed:', analysis.error);
        return { success: false, error: analysis.error };
      }

      const recommendation = analysis.recommendation;

      // Store signal in database
      const signalId = this.storeSignal(recommendation, currentPrice, {
        candlesticks: candlestickData.slice(-5),
        timestamp: new Date().toISOString()
      });

      // Auto-execute if confidence is high enough and action is not hold
      let executionResult = null;
      if (recommendation.action !== 'hold' && recommendation.confidence >= 0.7) {
        console.log('⚡ High confidence signal - attempting auto-execution...');
        executionResult = await this.executeSignal(signalId, currentPrice);
      } else {
        console.log(`📋 Signal stored for manual review (Confidence: ${(recommendation.confidence * 100).toFixed(0)}%)`);
      }

      return {
        success: true,
        signalId,
        recommendation,
        executionResult
      };

    } catch (error) {
      console.error('Error in analysis loop:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get all pending signals
   */
  getPendingSignals() {
    return db.prepare(
      'SELECT * FROM trading_signals WHERE status = ? ORDER BY created_at DESC'
    ).all('pending');
  }

  /**
   * Get signal history
   */
  getSignalHistory(limit = 50) {
    return db.prepare(
      'SELECT * FROM trading_signals ORDER BY created_at DESC LIMIT ?'
    ).all(limit);
  }

  /**
   * Cancel a pending signal
   */
  cancelSignal(signalId) {
    db.prepare('UPDATE trading_signals SET status = ? WHERE id = ?')
      .run('cancelled', signalId);
  }

  /**
   * Calculate price change percentage
   */
  calculatePriceChange(oldPrice, newPrice) {
    if (!oldPrice || !newPrice) return 0;
    return Math.abs((newPrice - oldPrice) / oldPrice);
  }

  /**
   * Get the latest candle timestamp from candlestick data
   */
  getLatestCandleTimestamp(candlestickData) {
    if (!candlestickData || candlestickData.length === 0) return null;
    const latestCandle = candlestickData[candlestickData.length - 1];
    return latestCandle.id * 1000; // Convert to milliseconds
  }

  /**
   * Check if a new 1-minute candle has closed
   */
  hasNewCandleClosed(candlestickData) {
    const latestTimestamp = this.getLatestCandleTimestamp(candlestickData);
    
    if (!latestTimestamp) return false;
    
    // If we don't have a last candle timestamp, this is the first check
    if (!this.lastCandleTimestamp) {
      this.lastCandleTimestamp = latestTimestamp;
      return false; // Don't trigger on first check
    }
    
    // Check if we have a new candle
    if (latestTimestamp > this.lastCandleTimestamp) {
      const now = Date.now();
      const timeSinceCandleClose = now - latestTimestamp;
      
      // Only trigger if we're within buffer period after candle close
      // This ensures we're analyzing fresh closed candles, not old data
      if (timeSinceCandleClose <= this.candleCloseBuffer) {
        this.lastCandleTimestamp = latestTimestamp;
        return true;
      }
      
      // Update timestamp even if outside buffer
      this.lastCandleTimestamp = latestTimestamp;
    }
    
    return false;
  }

  /**
   * Calculate market volatility from recent prices
   */
  calculateVolatility() {
    if (this.priceHistory.length < 10) return 0;
    
    const prices = this.priceHistory.slice(-20);
    let totalChange = 0;
    
    for (let i = 1; i < prices.length; i++) {
      const change = Math.abs((prices[i] - prices[i-1]) / prices[i-1]);
      totalChange += change;
    }
    
    return totalChange / (prices.length - 1);
  }

  /**
   * Check if price reached any trigger levels
   */
  checkTriggerPriceReached(currentPrice) {
    const triggers = [];
    
    for (const [signalId, triggerPrice] of this.pendingTriggers.entries()) {
      const priceDiff = Math.abs(currentPrice - triggerPrice) / triggerPrice;
      
      // If within 0.5% of trigger price
      if (priceDiff <= 0.005) {
        triggers.push({ signalId, triggerPrice });
      }
    }
    
    return triggers;
  }

  /**
   * Decide if we should run analysis based on current conditions
   */
  shouldRunAnalysis(currentPrice, candlestickData) {
    const now = Date.now();
    
    // First run - always analyze
    if (!this.lastAnalysisTime) {
      return { should: true, reason: 'Initial analysis', priority: 'high' };
    }

    // Time since last analysis
    const timeSinceLastAnalysis = now - this.lastAnalysisTime;
    
    // PRIORITY 1: New 1-minute candle closed (PRIMARY TRIGGER)
    if (this.hasNewCandleClosed(candlestickData)) {
      // Only if enough time passed since last analysis
      if (timeSinceLastAnalysis >= this.minTimeBetweenAnalysis) {
        return { 
          should: true, 
          reason: '1-minute candle closed', 
          priority: 'high',
          trigger: 'candle_close'
        };
      } else {
        // Candle closed but too soon - wait a bit
        return { 
          should: false, 
          reason: 'Candle closed but too soon since last analysis' 
        };
      }
    }
    
    // PRIORITY 2: Urgent price change (3%+) - Bypass minimum time
    if (this.lastAnalysisPrice) {
      const priceChange = this.calculatePriceChange(this.lastAnalysisPrice, currentPrice);
      
      if (priceChange >= this.urgentPriceThreshold) {
        return { 
          should: true, 
          reason: `URGENT: Price changed ${(priceChange * 100).toFixed(2)}% (≥${(this.urgentPriceThreshold * 100).toFixed(1)}%)`,
          priority: 'urgent',
          trigger: 'urgent_price'
        };
      }
    }
    
    // Don't analyze if too soon (minimum 2 min) - unless urgent
    if (timeSinceLastAnalysis < this.minTimeBetweenAnalysis) {
      return { should: false, reason: `Too soon (min ${this.minTimeBetweenAnalysis / 60000}min)` };
    }
    
    // PRIORITY 3: Force analysis if too much time passed (30 min)
    if (timeSinceLastAnalysis >= this.maxTimeBetweenAnalysis) {
      return { 
        should: true, 
        reason: 'Maximum time reached (30min)',
        priority: 'medium',
        trigger: 'max_time'
      };
    }

    // PRIORITY 4: Significant price change (1.5%+)
    if (this.lastAnalysisPrice) {
      const priceChange = this.calculatePriceChange(this.lastAnalysisPrice, currentPrice);
      
      // Calculate volatility
      const volatility = this.calculateVolatility();
      
      // Adjust threshold based on volatility
      let threshold = this.priceChangeThreshold;
      if (volatility > this.volatilityThreshold) {
        // High volatility - be more sensitive
        threshold = this.priceChangeThreshold * 0.7; // 1.05% instead of 1.5%
      }
      
      if (priceChange >= threshold) {
        return { 
          should: true, 
          reason: `Price changed ${(priceChange * 100).toFixed(2)}% (threshold: ${(threshold * 100).toFixed(2)}%)`,
          priority: 'medium',
          trigger: 'price_change'
        };
      }
    }

    // PRIORITY 5: Price reached trigger level from previous signal
    const triggers = this.checkTriggerPriceReached(currentPrice);
    if (triggers.length > 0) {
      return { 
        should: true, 
        reason: `Price reached trigger level: $${triggers[0].triggerPrice}`,
        priority: 'high',
        trigger: 'trigger_price'
      };
    }

    // If we've had many consecutive holds, reduce frequency
    if (this.consecutiveHolds >= 3) {
      if (timeSinceLastAnalysis < this.minTimeBetweenAnalysis * 3) {
        return { should: false, reason: 'Multiple holds - waiting longer' };
      }
    }

    return { should: false, reason: 'Waiting for 1-min candle close or significant change' };
  }

  /**
   * Process real-time price update (called from WebSocket)
   */
  async onPriceUpdate(currentPrice, candlestickData) {
    try {
      if (!this.isRunning) return;

      // Update price history
      this.priceHistory.push(currentPrice);
      if (this.priceHistory.length > 50) {
        this.priceHistory.shift();
      }

      // Update last price
      this.lastPrice = currentPrice;

      // Check if we should analyze
      const decision = this.shouldRunAnalysis(currentPrice, candlestickData);
      
      if (decision.should) {
        const priorityEmoji = {
          'urgent': '🚨',
          'high': '🎯',
          'medium': '📊'
        };
        
        const triggerEmoji = {
          'candle_close': '🕐',
          'urgent_price': '🚨',
          'trigger_price': '🎯',
          'price_change': '📈',
          'max_time': '⏰'
        };
        
        console.log(`\n${priorityEmoji[decision.priority] || '🎯'} ${triggerEmoji[decision.trigger] || ''} TRIGGER: ${decision.reason}`);
        console.log(`💵 Price: $${currentPrice.toFixed(2)}`);
        
        if (decision.trigger === 'candle_close') {
          const candleTime = new Date(this.lastCandleTimestamp).toLocaleTimeString();
          console.log(`🕐 15-min candle closed at: ${candleTime}`);
        }
        
        // Run analysis
        const result = await this.runAnalysis(candlestickData, currentPrice);
        
        // Update tracking
        this.lastAnalysisTime = Date.now();
        this.lastAnalysisPrice = currentPrice;
        
        // Track consecutive holds
        if (result.success && result.recommendation) {
          if (result.recommendation.action === 'hold') {
            this.consecutiveHolds++;
          } else {
            this.consecutiveHolds = 0;
            
            // If we got a buy/sell signal with trigger price, track it
            if (result.recommendation.triggerPrice) {
              this.pendingTriggers.set(result.signalId, result.recommendation.triggerPrice);
            }
          }
        }
        
        return result;
      } else {
        // Log why we're not analyzing (but less verbose)
        if (Math.random() < 0.02) { // 2% of the time, log status
          console.log(`⏸️  Waiting... ${decision.reason} | Price: $${currentPrice.toFixed(2)}`);
        }
      }

      return { skipped: true, reason: decision.reason };

    } catch (error) {
      console.error('Error processing price update:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Start auto-trading (event-driven mode)
   */
  start() {
    if (this.isRunning) {
      return { success: false, error: 'Already running' };
    }

    this.isRunning = true;
    this.lastAnalysisTime = null; // Reset to trigger initial analysis
    this.lastAnalysisPrice = null;
    this.lastCandleTimestamp = null; // Reset candle tracking
    this.consecutiveHolds = 0;
    this.pendingTriggers.clear();
    this.priceHistory = [];

    console.log('✅ Auto-trading started (Event-Driven Mode)');
    console.log('📊 Primary Triggers (Priority Order):');
    console.log(`   1. 🕐 1-min candle close (PRIMARY - FAST TRADING)`);
    console.log(`   2. 🚨 Urgent price change: ±${(this.urgentPriceThreshold * 100).toFixed(1)}% (bypasses min time)`);
    console.log(`   3. ⏰ Max time without analysis: ${this.maxTimeBetweenAnalysis / 60000} minutes`);
    console.log(`   4. 📈 Significant price change: ±${(this.priceChangeThreshold * 100).toFixed(1)}%`);
    console.log(`   5. 🎯 Price reaches trigger level from previous signal`);
    console.log(`📋 Settings:`);
    console.log(`   - Min interval: ${this.minTimeBetweenAnalysis / 60000} minutes`);
    console.log(`   - Volatility adaptation: ${(this.volatilityThreshold * 100).toFixed(1)}% threshold`);

    return { 
      success: true, 
      message: 'Auto-trading started',
      config: {
        priceChangeThreshold: this.priceChangeThreshold,
        minInterval: this.minTimeBetweenAnalysis,
        maxInterval: this.maxTimeBetweenAnalysis
      }
    };
  }

  /**
   * Stop auto-trading
   */
  stop() {
    if (!this.isRunning) {
      return { success: false, error: 'Not running' };
    }

    this.isRunning = false;
    
    console.log('⏹️  Auto-trading stopped');
    
    return { 
      success: true, 
      message: 'Auto-trading stopped',
      stats: {
        consecutiveHolds: this.consecutiveHolds,
        trackedPrices: this.priceHistory.length,
        pendingTriggers: this.pendingTriggers.size
      }
    };
  }

  /**
   * Get auto-trading status
   */
  getStatus() {
    const volatility = this.calculateVolatility();
    const timeSinceLastAnalysis = this.lastAnalysisTime 
      ? Date.now() - this.lastAnalysisTime 
      : null;
    
    const timeSinceLastCandle = this.lastCandleTimestamp
      ? Date.now() - this.lastCandleTimestamp
      : null;
    
    // Calculate next expected 15-min candle close
    let nextCandleEstimate = null;
    if (this.lastCandleTimestamp) {
      nextCandleEstimate = new Date(this.lastCandleTimestamp + (15 * 60 * 1000)).toISOString();
    }

    return {
      isRunning: this.isRunning,
      lastPrice: this.lastPrice,
      lastAnalysisTime: this.lastAnalysisTime ? new Date(this.lastAnalysisTime).toISOString() : null,
      lastAnalysisPrice: this.lastAnalysisPrice,
      timeSinceLastAnalysis: timeSinceLastAnalysis ? Math.floor(timeSinceLastAnalysis / 1000) : null,
      consecutiveHolds: this.consecutiveHolds,
      currentVolatility: volatility,
      timeframe: {
        primary: this.primaryTimeframe,
        lastCandleTime: this.lastCandleTimestamp ? new Date(this.lastCandleTimestamp).toISOString() : null,
        timeSinceLastCandle: timeSinceLastCandle ? Math.floor(timeSinceLastCandle / 1000) : null,
        nextCandleEstimate: nextCandleEstimate
      },
      pendingTriggers: Array.from(this.pendingTriggers.entries()).map(([id, price]) => ({
        signalId: id,
        triggerPrice: price
      })),
      config: {
        priceChangeThreshold: this.priceChangeThreshold,
        urgentPriceThreshold: this.urgentPriceThreshold,
        minInterval: this.minTimeBetweenAnalysis / 60000,
        maxInterval: this.maxTimeBetweenAnalysis / 60000,
        volatilityThreshold: this.volatilityThreshold
      },
      moneyManagement: {
        maxRiskPerTrade: this.maxRiskPerTrade,
        conservativeRisk: this.conservativeRisk,
        minTradeAmount: this.minTradeAmount,
        maxPositionSize: this.maxPositionSize,
        currentBalance: this.getCurrentBalance(),
        currentHoldings: this.getHoldings(this.defaultSymbol.replace('usdt', ''))
      }
    };
  }

  /**
   * Update auto-trading configuration
   */
  updateConfig(config) {
    // Trigger settings
    if (config.priceChangeThreshold) {
      this.priceChangeThreshold = config.priceChangeThreshold;
    }
    if (config.minInterval) {
      this.minTimeBetweenAnalysis = config.minInterval * 60000;
    }
    if (config.maxInterval) {
      this.maxTimeBetweenAnalysis = config.maxInterval * 60000;
    }
    if (config.volatilityThreshold) {
      this.volatilityThreshold = config.volatilityThreshold;
    }

    // Money management settings
    if (config.maxRiskPerTrade !== undefined) {
      this.maxRiskPerTrade = Math.min(0.1, Math.max(0.01, config.maxRiskPerTrade)); // Clamp between 1-10%
      console.log(`💰 Max risk per trade updated: ${(this.maxRiskPerTrade * 100).toFixed(1)}%`);
    }
    if (config.conservativeRisk !== undefined) {
      this.conservativeRisk = Math.min(0.05, Math.max(0.005, config.conservativeRisk)); // Clamp between 0.5-5%
      console.log(`💰 Conservative risk updated: ${(this.conservativeRisk * 100).toFixed(1)}%`);
    }
    if (config.minTradeAmount !== undefined) {
      this.minTradeAmount = Math.max(1, config.minTradeAmount); // Minimum $1
      console.log(`💰 Min trade amount updated: $${this.minTradeAmount}`);
    }
    if (config.maxPositionSize !== undefined) {
      this.maxPositionSize = Math.min(0.5, Math.max(0.1, config.maxPositionSize)); // Clamp between 10-50%
      console.log(`💰 Max position size updated: ${(this.maxPositionSize * 100).toFixed(0)}%`);
    }

    console.log('⚙️  Configuration updated:', config);
    
    return { 
      success: true, 
      message: 'Configuration updated',
      config: this.getStatus().config,
      moneyManagement: this.getStatus().moneyManagement
    };
  }
}

// Create singleton instance
const aiTradingService = new AITradingService();

module.exports = aiTradingService;

