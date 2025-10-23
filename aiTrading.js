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
    this.minTimeBetweenAnalysis = 0.1 * 60 * 1000; // Minimum 1 minute between analyses (match timeframe)
    this.maxTimeBetweenAnalysis = 1 * 60 * 1000; // Maximum 5 minutes without analysis (faster for 1min)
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
    
    // Auto-Execution Settings (configurable)
    this.autoExecutionEnabled = true; // Enable/disable auto-execution
    this.autoExecuteBuy = true; // Auto-execute buy signals
    this.autoExecuteSell = true; // Auto-execute sell signals
    this.minBuyConfidence = 0.69; // Minimum confidence for auto-buy (higher = safer)
    this.minSellConfidence = 0.60; // Minimum confidence for auto-sell (lower = take profits faster)
    this.autoBuyOnDipOnly = true; // Only auto-buy when price is falling (not chasing)
    this.autoSellProfitThreshold = 0.5; // Auto-sell when profit ≥ this % (regardless of confidence)
    this.autoSellLossThreshold = -1.5; // Auto-sell when loss ≤ this % (stop loss)
    
    // Tracking
    this.pendingTriggers = new Map(); // Track trigger prices from signals
    this.priceHistory = []; // Track recent prices for volatility calculation
    this.consecutiveHolds = 0; // Track consecutive hold signals
    this.lastTradeTime = null; // Track last trade to prevent overtrading
    this.minTimeBetweenTrades = 2 * 60 * 1000; // Minimum 2 minutes between trades
    
    console.log('🤖 AI Trading Service initialized (Event-Driven Mode)');
    console.log(`💰 Money Management: Max ${(this.maxRiskPerTrade * 100).toFixed(1)}% risk, Max ${(this.maxPositionSize * 100).toFixed(0)}% position size`);
    console.log(`🤖 Auto-Execution: ${this.autoExecutionEnabled ? 'ENABLED' : 'DISABLED'} | Buy: ${this.autoExecuteBuy ? 'ON' : 'OFF'} | Sell: ${this.autoExecuteSell ? 'ON' : 'OFF'}`);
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

  getLastBuyPrice(symbol) {
    symbol = 'ETH';
    const lastBuy = db.prepare('SELECT price FROM trades WHERE account_id = ? AND symbol = ? AND type = ? ORDER BY id DESC LIMIT 1').get(this.accountId, symbol.toUpperCase(), 'buy');
    return lastBuy ? lastBuy.price : 0;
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

  calculateRSI(candlestickData, period = 14) {
    if (candlestickData.length < period + 1) {
        throw new Error(`Need at least ${period + 1} candles for RSI calculation`);
    }

    // Extract closing prices (most recent first)
    const closes = candlestickData.map(candle => candle.close);
    
    let gains = [];
    let losses = [];
    
    // Calculate price changes
    for (let i = 1; i < closes.length; i++) {
        const change = closes[i-1] - closes[i]; // Note: reversed because your data is most recent first
        gains.push(change > 0 ? change : 0);
        losses.push(change < 0 ? Math.abs(change) : 0);
    }
    
    // Calculate initial averages
    let avgGain = gains.slice(0, period).reduce((sum, gain) => sum + gain, 0) / period;
    let avgLoss = losses.slice(0, period).reduce((sum, loss) => sum + loss, 0) / period;
    
    // Calculate RS and RSI for the most recent period
    const rs = avgGain / avgLoss;
    const rsi = 100 - (100 / (1 + rs));
    
    return {
        rsi: Math.round(rsi * 100) / 100,
        trend: rsi > 70 ? 'overbought' : rsi < 30 ? 'oversold' : 'neutral'
    };
  }

  calculateAdvancedIndicators(candlestickData) {
    // RSI for different periods
    const rsi14 = this.calculateRSI(candlestickData.slice(-15), 14);
    const rsi7 = this.calculateRSI(candlestickData.slice(-8), 7);
    
    // Simple Moving Averages
    const closes = candlestickData.map(c => c.close);
    const sma5 = closes.slice(0, 5).reduce((a, b) => a + b, 0) / 5;
    const sma20 = closes.slice(0, 20).reduce((a, b) => a + b, 0) / 20;
    
    // Volume analysis (last 5 candles vs average)
    const recentVolume = candlestickData.slice(0, 5).reduce((sum, c) => sum + c.vol, 0) / 5;
    const avgVolume = candlestickData.slice(0, 20).reduce((sum, c) => sum + c.vol, 0) / 20;
    const volumeRatio = recentVolume / avgVolume;
    
    return {
        rsi: {
            rsi14: rsi14.rsi,
            rsi7: rsi7.rsi,
            trend: rsi14.trend
        },
        movingAverages: {
            sma5: Math.round(sma5 * 100) / 100,
            sma20: Math.round(sma20 * 100) / 100,
            trend: sma5 > sma20 ? 'bullish' : 'bearish'
        },
        volume: {
            ratio: Math.round(volumeRatio * 100) / 100,
            signal: volumeRatio > 1.5 ? 'high' : volumeRatio < 0.7 ? 'low' : 'normal'
        }
    };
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
      
      // Get last buy price for sell decision context
      const lastBuyPrice = this.getLastBuyPrice(this.defaultSymbol) || 0;
      
      // Calculate profit/loss for context
      const unrealizedPnL = holdings.amount > 0 && lastBuyPrice > 0
        ? ((currentPrice - lastBuyPrice) / lastBuyPrice) * 100
        : 0;
      const profitInUSDT = holdings.amount * (currentPrice - lastBuyPrice);
      
      // Prepare analysis prompt
      const systemPrompt = `You are a cryptocurrency SCALPING AI with STRICT PROFIT-TAKING rules.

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

CURRENT POSITION:
- Portfolio: $${totalPortfolioValue.toFixed(2)} (${balance.toFixed(2)} USDT + ${holdings.amount.toFixed(4)} ETH)
- Holdings: ${holdings.amount.toFixed(4)} ETH @ avg entry $${lastBuyPrice.toFixed(2)}
- Current Price: $${currentPrice.toFixed(2)}
- Unrealized P&L: ${unrealizedPnL.toFixed(2)}% (${profitInUSDT >= 0 ? '+' : ''}$${profitInUSDT.toFixed(2)})

CRITICAL TRADING RULES:

🎯 PROFIT-TAKING (PRIORITY #1):
${holdings.amount > 0 && unrealizedPnL > 0 ? `
⚠️ YOU ARE IN PROFIT! Consider these rules:
- If profit ≥ 0.5% AND price rising = SELL to lock gains
- If profit ≥ 1% = STRONG SELL signal (take profit!)
- If profit ≥ 2% = MUST SELL immediately (excellent scalp!)
- Current profit: ${unrealizedPnL.toFixed(2)}% - EVALUATE SELLING NOW!
` : ''}

📉 STOP-LOSS (PRIORITY #2):
${holdings.amount > 0 && unrealizedPnL < 0 ? `
⚠️ YOU ARE IN LOSS! Risk management:
- If loss ≥ -1% = Consider cutting losses
- If loss ≥ -2% = STRONG SELL signal (stop loss!)
- Current loss: ${unrealizedPnL.toFixed(2)}% - EVALUATE EXITING!
` : ''}

💰 MONEY MANAGEMENT:
- NEVER risk more than 3% of portfolio per trade
- Max position: ${(this.maxPositionSize * 100).toFixed(0)}% of portfolio

POSITION SIZING:
- Low confidence (50-65%): ${safeAmountLow.toFixed(4)} ETH
- Medium confidence (65-80%): ${safeAmountMedium.toFixed(4)} ETH
- High confidence (80%+): ${safeAmountHigh.toFixed(4)} ETH

🎯 SCALPING STRATEGY (1-minute):

${holdings.amount === 0 ? `
═══════════════════════════════════════
🟢 NO POSITION - LOOKING TO BUY LOW
═══════════════════════════════════════

BUY SIGNALS (need 2-3 of these):
✅ Price FALLING and approaching support (buy the dip!)
✅ RSI oversold (<35) and starting to turn up
✅ Bullish reversal pattern (hammer, bullish engulfing)
✅ Volume spike on down move (capitulation)
✅ Price at recent low or support level
✅ Short-term downtrend REVERSING (higher low forming)

WAIT/HOLD WHEN:
⏸️ Price RISING rapidly (overbought, don't chase!)
⏸️ RSI >65 (too high to enter)
⏸️ No clear support level nearby
⏸️ Low volume/sideways chop
⏸️ Price near resistance

🎯 IDEAL ENTRY: Buy when price is DOWN, RSI low, at support, showing reversal signs
⛔ AVOID: Buying when price is UP, RSI high, at resistance
` : `
═══════════════════════════════════════
🔴 HOLDING POSITION - LOOKING TO SELL HIGH
═══════════════════════════════════════
Entry Price: $${lastBuyPrice.toFixed(2)} | Current P&L: ${unrealizedPnL.toFixed(2)}%

${unrealizedPnL >= 0.5 ? `
🎯 IN PROFIT! Priority: TAKE PROFIT NOW!

SELL SIGNALS (need just 1):
✅ Profit ≥0.5% → SELL to lock gains!
✅ Profit ≥1% → STRONG SELL! (excellent scalp)
✅ Price RISING into resistance → SELL on strength!
✅ RSI >65 → SELL before reversal!
✅ Bearish reversal pattern forming → EXIT NOW!
✅ Volume declining on uptrend → Weak momentum, sell!

⛔ DO NOT HOLD waiting for more profit - TAKE THE GAIN!
` : unrealizedPnL <= -1.0 ? `
⚠️ IN LOSS! Priority: CUT LOSSES OR WAIT FOR BOUNCE

SELL SIGNALS (stop loss):
✅ Loss ≥-2% → SELL immediately! (hard stop loss)
✅ Loss ≥-1.5% + price still falling → SELL to prevent worse
✅ Broke key support → SELL, downtrend confirmed
✅ RSI <30 but not bouncing → SELL, more downside likely

HOLD IF:
⏸️ Loss <-1% but showing reversal (wait for bounce)
⏸️ RSI oversold (<25) and forming higher low
⏸️ Strong support nearby with volume spike
⏸️ Bullish reversal pattern forming at support

⚠️ Better to take small loss than wait for big loss!
` : `
⏸️ SMALL PROFIT/LOSS (±0.5%)

SELL IF (take profit or prevent loss):
✅ Any profit + RSI >70 → SELL before reversal
✅ Any profit + resistance nearby → SELL on strength  
✅ Price rising → SELL for quick profit
✅ Bearish pattern → SELL to avoid loss

HOLD IF:
⏸️ Price consolidating (no clear direction)
⏸️ Small profit but strong uptrend continues
⏸️ Volume increasing (more upside potential)
⏸️ Just entered, wait for 0.5%+ target
`}
═══════════════════════════════════════
`}

⛔ CRITICAL RULES:
- When NO position + price FALLING → Look to BUY (buy low!)
- When NO position + price RISING → WAIT (don't chase!)
- When HAVE position + IN PROFIT → SELL (take profit!)
- When HAVE position + IN LOSS ≥-2% → SELL (stop loss!)
- NEVER buy when already holding
- NEVER hold when profit ≥1% (ALWAYS take it!)

For SELL: Max ${holdings.amount.toFixed(4)} ETH available`;


      // Simplify candlestick data (last 20 candles)
      const recentData = candlestickData.slice(-50).map(candle => ({
        time: new Date(candle.id * 1000).toISOString(),
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.vol
      }));

      const indicators = this.calculateAdvancedIndicators(candlestickData);
      
      // Calculate price trend
      const recentCandles = candlestickData.slice(0, 5);
      const priceChange5min = ((recentCandles[0].close - recentCandles[4].close) / recentCandles[4].close) * 100;
      const priceDirection = priceChange5min > 0.2 ? '📈 RISING' : priceChange5min < -0.2 ? '📉 FALLING' : '➡️ FLAT';
      const recentHigh = Math.max(...recentCandles.map(c => c.high));
      const recentLow = Math.min(...recentCandles.map(c => c.low));
      const pricePosition = ((currentPrice - recentLow) / (recentHigh - recentLow)) * 100;

      const userPrompt = `Symbol: ${this.defaultSymbol.toUpperCase()}
          Current Price: $${currentPrice}
          Timeframe: 1 minute (FAST SCALPING)
          
          📊 MARKET CONTEXT:
          - Price Direction: ${priceDirection} (${priceChange5min >= 0 ? '+' : ''}${priceChange5min.toFixed(2)}% last 5 candles)
          - Price Position: ${pricePosition.toFixed(0)}% of recent range (0%=low, 100%=high)
          - Recent Range: $${recentLow.toFixed(2)} - $${recentHigh.toFixed(2)}
          ${holdings.amount === 0 ? 
            priceDirection.includes('FALLING') ? '🟢 Price falling = BUYING OPPORTUNITY!' : 
            priceDirection.includes('RISING') ? '⚠️ Price rising = WAIT, don\'t chase!' : '⏸️ Sideways = Wait for clear direction' 
          : ''}
          
          🔍 TECHNICAL INDICATORS:
          - RSI(14): ${indicators.rsi.rsi14} (${indicators.rsi.trend})
          - RSI(7): ${indicators.rsi.rsi7}
          - Moving Averages: SMA5=$${indicators.movingAverages.sma5}, SMA20=$${indicators.movingAverages.sma20} (${indicators.movingAverages.trend})
          - Volume: ${indicators.volume.ratio}x average (${indicators.volume.signal})
          
          🎯 KEY SIGNALS:
          ${holdings.amount === 0 && indicators.rsi.rsi14 < 35 && priceDirection.includes('FALLING') ? '✅ OVERSOLD + FALLING = STRONG BUY SETUP!' : ''}
          ${holdings.amount === 0 && indicators.rsi.rsi14 > 65 && priceDirection.includes('RISING') ? '⛔ OVERBOUGHT + RISING = DON\'T BUY!' : ''}
          ${holdings.amount > 0 && unrealizedPnL >= 0.5 && priceDirection.includes('RISING') ? '✅ IN PROFIT + RISING = SELL NOW!' : ''}
          ${holdings.amount > 0 && unrealizedPnL <= -1 && priceDirection.includes('FALLING') ? '⚠️ IN LOSS + FALLING = CONSIDER STOP LOSS!' : ''}
          ${indicators.volume.signal === 'high' ? '📈 HIGH VOLUME = Strong move confirmation' : ''}
          ${currentPrice < indicators.movingAverages.sma20 ? '📉 Below SMA20 = Support test' : '📈 Above SMA20 = Bullish territory'}
          
          Recent Candlestick Data (last 50 x 1min candles):
          ${JSON.stringify(recentData, null, 2)}

          Analyze the market context carefully. Remember:
          - NO position + falling price = BUY opportunity
          - NO position + rising price = WAIT
          - HAVE position + profit + rising = SELL to take profit
          - HAVE position + loss + falling = SELL to cut loss
          
          Provide your trading recommendation in JSON format.`;
      console.log("systemPrompt",systemPrompt);

      console.log("test",userPrompt);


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

      // ENFORCE TRADING RULES - Override AI if needed
      
      // RULE 1: Force SELL if in profit ≥1% (take profit!)
      if (holdings.amount > 0 && unrealizedPnL >= 1.0) {
        console.log(`🎯 PROFIT OVERRIDE: ${unrealizedPnL.toFixed(2)}% profit detected! Forcing SELL...`);
        recommendation.action = 'sell';
        recommendation.confidence = Math.max(0.8, recommendation.confidence); // High confidence
        recommendation.suggestedAmount = holdings.amount; // Sell all
        recommendation.reasoning = `PROFIT-TAKING: ${unrealizedPnL.toFixed(2)}% gain detected. Taking profit! ${recommendation.reasoning}`;
      }
      
      // RULE 2: Force SELL if loss ≥2% (stop loss!)
      if (holdings.amount > 0 && unrealizedPnL <= -2.0) {
        console.log(`⚠️ STOP-LOSS OVERRIDE: ${unrealizedPnL.toFixed(2)}% loss detected! Forcing SELL...`);
        recommendation.action = 'sell';
        recommendation.confidence = Math.max(0.75, recommendation.confidence);
        recommendation.suggestedAmount = holdings.amount; // Sell all
        recommendation.reasoning = `STOP-LOSS: ${unrealizedPnL.toFixed(2)}% loss. Cutting losses! ${recommendation.reasoning}`;
      }
      
      // RULE 3: Prevent BUY when already holding (unless it's a clear bottom)
      if (recommendation.action === 'buy' && holdings.amount > 0) {
        console.warn(`⚠️ BUY BLOCKED: Already holding ${holdings.amount.toFixed(4)} ETH. Converting to HOLD.`);
        recommendation.action = 'hold';
        recommendation.reasoning = `Cannot buy - already holding position. ${recommendation.reasoning}`;
      }
      
      // RULE 4: Prevent SELL when no holdings
      if (recommendation.action === 'sell' && holdings.amount === 0) {
        console.warn(`⚠️ SELL BLOCKED: No ETH holdings to sell. Converting to HOLD.`);
        recommendation.action = 'hold';
        recommendation.reasoning = `Cannot sell - no position. ${recommendation.reasoning}`;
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
        if (recommendation.action === 'buy' && recommendation.suggestedAmount > safeAmount * 1.2) {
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

      // Auto-execute based on configurable settings
      let executionResult = null;
      
      // Calculate P&L for auto-execution decision
      const lastBuyPrice = this.getLastBuyPrice(this.defaultSymbol) || 0;
      const unrealizedPnL = holdings.amount > 0 && lastBuyPrice > 0
        ? ((currentPrice - lastBuyPrice) / lastBuyPrice) * 100
        : 0;
      
      // Calculate price trend for buy decisions
      const recentCandles = candlestickData.slice(0, 5);
      const priceChange = ((recentCandles[0].close - recentCandles[4].close) / recentCandles[4].close) * 100;
      const isPriceFalling = priceChange < -0.2;
      
      // Check if enough time passed since last trade (prevent overtrading)
      const timeSinceLastTrade = this.lastTradeTime ? Date.now() - this.lastTradeTime : Infinity;
      const canTrade = timeSinceLastTrade >= this.minTimeBetweenTrades;
      
      if (!canTrade) {
        console.log(`⏳ Too soon since last trade (${Math.floor(timeSinceLastTrade / 1000)}s ago). Waiting ${Math.floor((this.minTimeBetweenTrades - timeSinceLastTrade) / 1000)}s more...`);
      }
      
      // Determine if we should auto-execute
      let shouldAutoExecute = true;
      let executionReason = '';
      
      if (!this.autoExecutionEnabled) {
        executionReason = 'Auto-execution disabled';
      } else if (recommendation.action === 'hold') {
        executionReason = 'HOLD signal - no action';
      } else if (!canTrade) {
        executionReason = 'Too soon since last trade';
      } else if (recommendation.action === 'buy') {
        // AUTO-BUY LOGIC
        if (!this.autoExecuteBuy) {
          executionReason = 'Auto-buy disabled';
        } else if (this.autoBuyOnDipOnly && !isPriceFalling) {
          executionReason = `Price rising (${priceChange.toFixed(2)}%) - only auto-buy on dips`;
        } else if (recommendation.confidence < this.minBuyConfidence) {
          executionReason = `Buy confidence too low (${(recommendation.confidence * 100).toFixed(0)}% < ${(this.minBuyConfidence * 100).toFixed(0)}%)`;
        } else {
          shouldAutoExecute = true;
          executionReason = `✅ AUTO-BUY: High confidence (${(recommendation.confidence * 100).toFixed(0)}%)${isPriceFalling ? ' + Price dipping' : ''}`;
        }
      } else if (recommendation.action === 'sell') {
        // AUTO-SELL LOGIC (more aggressive)
        if (!this.autoExecuteSell) {
          executionReason = 'Auto-sell disabled';
        } else if (unrealizedPnL >= this.autoSellProfitThreshold) {
          // ALWAYS auto-sell when profit target reached
          shouldAutoExecute = true;
          executionReason = `✅ AUTO-SELL PROFIT: ${unrealizedPnL.toFixed(2)}% gain (≥${this.autoSellProfitThreshold}% target)`;
        } else if (unrealizedPnL <= this.autoSellLossThreshold) {
          // ALWAYS auto-sell when stop loss triggered
          shouldAutoExecute = true;
          executionReason = `⚠️ AUTO-SELL STOP-LOSS: ${unrealizedPnL.toFixed(2)}% loss (≤${this.autoSellLossThreshold}% limit)`;
        } else if (recommendation.confidence >= this.minSellConfidence) {
          // Auto-sell on high confidence even without profit target
          shouldAutoExecute = true;
          executionReason = `✅ AUTO-SELL: High confidence (${(recommendation.confidence * 100).toFixed(0)}%)`;
        } else {
          executionReason = `Sell confidence too low (${(recommendation.confidence * 100).toFixed(0)}% < ${(this.minSellConfidence * 100).toFixed(0)}%)`;
        }
      }
      
      // Execute if conditions are met
      if (shouldAutoExecute) {
        console.log(`\n${'='.repeat(60)}`);
        console.log(`🤖 AUTOMATIC TRADE EXECUTION`);
        console.log(`${'='.repeat(60)}`);
        console.log(`⚡ ${executionReason}`);
        console.log(`💰 Executing: ${recommendation.action.toUpperCase()} ${recommendation.suggestedAmount.toFixed(4)} ETH @ $${currentPrice.toFixed(2)}`);
        console.log(`🎯 Confidence: ${(recommendation.confidence * 100).toFixed(0)}%`);
        console.log(`📊 Reasoning: ${recommendation.reasoning}`);
        
        executionResult = await this.executeSignal(signalId, currentPrice);
        
        if (executionResult.success) {
          this.lastTradeTime = Date.now(); // Update last trade time
          console.log(`\n✅ TRADE EXECUTED AUTOMATICALLY!`);
          console.log(`💰 New Balance: $${executionResult.newBalance.toFixed(2)}`);
          console.log(`🪙 New Holdings: ${executionResult.newHoldings.toFixed(4)} ETH`);
          console.log(`${'='.repeat(60)}\n`);
        } else {
          console.error(`\n❌ AUTO-EXECUTION FAILED: ${executionResult.error}`);
          console.log(`${'='.repeat(60)}\n`);
        }
      } else {
        console.log(`\n📋 Signal stored for manual review (not auto-executed)`);
        console.log(`   Reason: ${executionReason}`);
        console.log(`   Action: ${recommendation.action.toUpperCase()} | Confidence: ${(recommendation.confidence * 100).toFixed(0)}%`);
        console.log(`   💡 You can manually execute this signal if desired\n`);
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
    this.lastTradeTime = null; // Reset trade timing
    this.consecutiveHolds = 0;
    this.pendingTriggers.clear();
    this.priceHistory = [];

    console.log('\n═══════════════════════════════════════════════════════');
    console.log('✅ AUTO-TRADING STARTED - FULLY AUTOMATIC MODE');
    console.log('═══════════════════════════════════════════════════════');
    console.log('🤖 Bot is now monitoring prices 24/7');
    console.log('⚡ Trades will execute AUTOMATICALLY when conditions are met');
    console.log('📊 You do NOT need to trigger anything manually!');
    console.log('═══════════════════════════════════════════════════════\n');
    
    console.log('📊 PRIMARY TRIGGERS (Automatic):');
    console.log(`   1. 🕐 1-min candle close (PRIMARY - FAST TRADING)`);
    console.log(`   2. 🚨 Urgent price change: ±${(this.urgentPriceThreshold * 100).toFixed(1)}% (bypasses min time)`);
    console.log(`   3. ⏰ Max time without analysis: ${this.maxTimeBetweenAnalysis / 60000} minutes`);
    console.log(`   4. 📈 Significant price change: ±${(this.priceChangeThreshold * 100).toFixed(1)}%`);
    console.log(`   5. 🎯 Price reaches trigger level from previous signal`);
    
    console.log(`\n📋 ANALYSIS SETTINGS:`);
    console.log(`   - Min interval: ${this.minTimeBetweenAnalysis / 60000} minutes`);
    console.log(`   - Volatility adaptation: ${(this.volatilityThreshold * 100).toFixed(1)}% threshold`);
    
    console.log(`\n🤖 AUTO-EXECUTION SETTINGS:`);
    console.log(`   - Auto-execution: ${this.autoExecutionEnabled ? '✅ ENABLED' : '❌ DISABLED'}`);
    console.log(`   - Auto-buy: ${this.autoExecuteBuy ? '✅ ON' : '❌ OFF'} (min ${(this.minBuyConfidence * 100).toFixed(0)}% confidence${this.autoBuyOnDipOnly ? ', dips only' : ''})`);
    console.log(`   - Auto-sell: ${this.autoExecuteSell ? '✅ ON' : '❌ OFF'} (min ${(this.minSellConfidence * 100).toFixed(0)}% confidence)`);
    console.log(`   - Profit target: ≥${this.autoSellProfitThreshold}% (auto-sell)`);
    console.log(`   - Stop loss: ≤${this.autoSellLossThreshold}% (auto-sell)`);
    console.log(`   - Min time between trades: ${this.minTimeBetweenTrades / 1000}s`);
    
    console.log(`\n💡 TIP: Watch this console for automatic trading activity!`);
    console.log(`═══════════════════════════════════════════════════════\n`);

    return { 
      success: true, 
      message: 'Auto-trading started',
      config: {
        priceChangeThreshold: this.priceChangeThreshold,
        minInterval: this.minTimeBetweenAnalysis,
        maxInterval: this.maxTimeBetweenAnalysis
      },
      autoExecution: {
        enabled: this.autoExecutionEnabled,
        autoBuy: this.autoExecuteBuy,
        autoSell: this.autoExecuteSell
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
      },
      autoExecution: {
        enabled: this.autoExecutionEnabled,
        autoBuy: this.autoExecuteBuy,
        autoSell: this.autoExecuteSell,
        minBuyConfidence: this.minBuyConfidence,
        minSellConfidence: this.minSellConfidence,
        autoBuyOnDipOnly: this.autoBuyOnDipOnly,
        autoSellProfitThreshold: this.autoSellProfitThreshold,
        autoSellLossThreshold: this.autoSellLossThreshold,
        minTimeBetweenTrades: this.minTimeBetweenTrades / 1000, // in seconds
        lastTradeTime: this.lastTradeTime ? new Date(this.lastTradeTime).toISOString() : null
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

    // Auto-execution settings
    if (config.autoExecutionEnabled !== undefined) {
      this.autoExecutionEnabled = config.autoExecutionEnabled;
      console.log(`🤖 Auto-execution: ${this.autoExecutionEnabled ? 'ENABLED' : 'DISABLED'}`);
    }
    if (config.autoExecuteBuy !== undefined) {
      this.autoExecuteBuy = config.autoExecuteBuy;
      console.log(`📊 Auto-buy: ${this.autoExecuteBuy ? 'ENABLED' : 'DISABLED'}`);
    }
    if (config.autoExecuteSell !== undefined) {
      this.autoExecuteSell = config.autoExecuteSell;
      console.log(`📊 Auto-sell: ${this.autoExecuteSell ? 'ENABLED' : 'DISABLED'}`);
    }
    if (config.minBuyConfidence !== undefined) {
      this.minBuyConfidence = Math.min(0.95, Math.max(0.5, config.minBuyConfidence)); // Clamp between 50-95%
      console.log(`🎯 Min buy confidence: ${(this.minBuyConfidence * 100).toFixed(0)}%`);
    }
    if (config.minSellConfidence !== undefined) {
      this.minSellConfidence = Math.min(0.95, Math.max(0.5, config.minSellConfidence)); // Clamp between 50-95%
      console.log(`🎯 Min sell confidence: ${(this.minSellConfidence * 100).toFixed(0)}%`);
    }
    if (config.autoBuyOnDipOnly !== undefined) {
      this.autoBuyOnDipOnly = config.autoBuyOnDipOnly;
      console.log(`📉 Auto-buy on dip only: ${this.autoBuyOnDipOnly ? 'YES' : 'NO'}`);
    }
    if (config.autoSellProfitThreshold !== undefined) {
      this.autoSellProfitThreshold = Math.max(0.1, config.autoSellProfitThreshold); // Minimum 0.1%
      console.log(`🎯 Auto-sell profit threshold: ${this.autoSellProfitThreshold}%`);
    }
    if (config.autoSellLossThreshold !== undefined) {
      this.autoSellLossThreshold = Math.min(-0.5, config.autoSellLossThreshold); // Maximum -0.5%
      console.log(`⚠️ Auto-sell loss threshold: ${this.autoSellLossThreshold}%`);
    }
    if (config.minTimeBetweenTrades !== undefined) {
      this.minTimeBetweenTrades = Math.max(30, config.minTimeBetweenTrades) * 1000; // Minimum 30 seconds
      console.log(`⏱️ Min time between trades: ${this.minTimeBetweenTrades / 1000}s`);
    }

    console.log('⚙️  Configuration updated:', config);
    
    return { 
      success: true, 
      message: 'Configuration updated',
      config: this.getStatus().config,
      moneyManagement: this.getStatus().moneyManagement,
      autoExecution: this.getStatus().autoExecution
    };
  }
}

// Create singleton instance
const aiTradingService = new AITradingService();

module.exports = aiTradingService;

