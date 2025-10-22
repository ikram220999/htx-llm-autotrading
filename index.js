require('dotenv').config(); // Load environment variables

const express = require('express');
const https = require('https');
const path = require('path');
const WebSocket = require('ws');
const http = require('http');
const zlib = require('zlib');
const TradingController = require('./controllers/tradingController');
const openAIService = require('./openai');
const aiTradingService = require('./aiTrading');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// HTX API base URLs
const HTX_API_BASE = 'api.huobi.pro';
const HTX_WS_URL = 'wss://api.huobi.pro/ws';

// Create HTTP server
const server = http.createServer(app);

// Create WebSocket server for client connections
const wss = new WebSocket.Server({ server });

// Store HTX WebSocket connection
let htxWsConnection = null;
let reconnectTimer = null;
const subscriptions = new Set();

// Helper function to make HTTPS GET requests to HTX API (for initial data)
function htxRequest(path) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: HTX_API_BASE,
      path: path,
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'HTX-API-Client'
      }
    };

    const req = https.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve(parsed);
        } catch (error) {
          reject(new Error('Failed to parse response'));
        }
      });
    });

    req.on('error', (error) => {
      reject(error);
    });

    req.end();
  });
}

// Connect to HTX WebSocket
function connectToHTX() {
  console.log('Connecting to HTX WebSocket...');
  
  htxWsConnection = new WebSocket(HTX_WS_URL);

  htxWsConnection.on('open', () => {
    console.log('Connected to HTX WebSocket');
    
    // Resubscribe to all active subscriptions
    subscriptions.forEach(sub => {
      htxWsConnection.send(JSON.stringify(sub));
    });
    
    // ALWAYS subscribe to 1min kline for auto-trading
    const tradingSymbol = aiTradingService.defaultSymbol;
    const tradingKlineSub = {
      sub: `market.${tradingSymbol}.kline.1min`,
      id: `auto_trading_1min`
    };
    
    htxWsConnection.send(JSON.stringify(tradingKlineSub));
    console.log(`🤖 Auto-trading subscribed to 1min kline: ${tradingSymbol}`);
    
    // Also subscribe to ticker for price updates
    const tradingTickerSub = {
      sub: `market.${tradingSymbol}.detail`,
      id: `auto_trading_ticker`
    };
    
    htxWsConnection.send(JSON.stringify(tradingTickerSub));
    console.log(`🤖 Auto-trading subscribed to ticker: ${tradingSymbol}`);
  });

  htxWsConnection.on('message', (data) => {
    // HTX sends gzip compressed data
    zlib.gunzip(data, (err, decompressed) => {
      if (err) {
        console.error('Error decompressing message:', err);
        return;
      }

      try {
        const message = JSON.parse(decompressed.toString());
        
        // Handle ping/pong
        if (message.ping) {
          htxWsConnection.send(JSON.stringify({ pong: message.ping }));
          console.log('🏓 Ping/Pong heartbeat');
          return;
        }

        // Log received data
        if (message.ch) {
          console.log('📡 Received data from HTX:', message.ch);
        } else if (message.subbed) {
          console.log('✅ Subscription confirmed:', message.subbed);
        }

        // Feed real-time 1min kline updates to AI trading service
        if (message.ch && message.ch.includes('.kline.1min') && message.tick) {
          const symbol = message.ch.split('.')[1]; // Extract symbol from channel
          
          // Only process if it matches the trading symbol
          if (symbol === aiTradingService.defaultSymbol) {
            const currentPrice = message.tick.close;
            
            // Fetch recent candlestick data and pass to AI
            htxRequest(`/market/history/kline?symbol=${symbol}&period=1min&size=100`)
              .then(klineData => {
                if (klineData.status === 'ok' && klineData.data) {
                  // Feed to AI trading service (non-blocking)
                  aiTradingService.onPriceUpdate(currentPrice, klineData.data)
                    .catch(err => console.error('AI trading update error:', err));
                }
              })
              .catch(err => console.error('Error fetching kline for AI:', err));
          }
        }
        
        // Also feed ticker updates for price monitoring
        if (message.ch && message.ch.includes('.detail') && message.tick) {
          const symbol = message.ch.split('.')[1];
          
          if (symbol === aiTradingService.defaultSymbol) {
            const currentPrice = message.tick.close;
            
            // For ticker updates, fetch 1min kline data
            htxRequest(`/market/history/kline?symbol=${symbol}&period=1min&size=100`)
              .then(klineData => {
                if (klineData.status === 'ok' && klineData.data) {
                  aiTradingService.onPriceUpdate(currentPrice, klineData.data)
                    .catch(err => console.error('AI trading update error:', err));
                }
              })
              .catch(err => console.error('Error fetching kline for AI:', err));
          }
        }

        // Broadcast to all connected clients
        const clientCount = wss.clients.size;
        wss.clients.forEach(client => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(message));
          }
        });
        console.log(`📤 Broadcasted to ${clientCount} client(s)`);
      } catch (error) {
        console.error('Error parsing WebSocket message:', error);
      }
    });
  });

  htxWsConnection.on('error', (error) => {
    console.error('HTX WebSocket error:', error);
  });

  htxWsConnection.on('close', () => {
    console.log('HTX WebSocket disconnected, reconnecting in 5 seconds...');
    htxWsConnection = null;
    
    // Reconnect after 5 seconds
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connectToHTX, 5000);
  });
}

// Initialize HTX WebSocket connection
connectToHTX();

// Handle client WebSocket connections
wss.on('connection', (ws) => {
  console.log('New client connected');

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      // Handle subscription requests
      if (data.sub) {
        console.log('Client subscribing to:', data.sub);
        subscriptions.add(data);
        
        // Forward subscription to HTX if connected
        if (htxWsConnection && htxWsConnection.readyState === WebSocket.OPEN) {
          htxWsConnection.send(JSON.stringify(data));
        }
      }
      
      // Handle unsubscription requests
      if (data.unsub) {
        console.log('Client unsubscribing from:', data.unsub);
        subscriptions.forEach(sub => {
          if (sub.sub === data.unsub) {
            subscriptions.delete(sub);
          }
        });
        
        // Forward unsubscription to HTX if connected
        if (htxWsConnection && htxWsConnection.readyState === WebSocket.OPEN) {
          htxWsConnection.send(JSON.stringify(data));
        }
      }
    } catch (error) {
      console.error('Error handling client message:', error);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
  });

  ws.on('error', (error) => {
    console.error('Client WebSocket error:', error);
  });
});

// Middleware
app.use(express.json());

// Enable CORS for local development
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
  next();
});

// Serve static files
app.use(express.static(path.join(__dirname)));

// Root endpoint - serve HTML
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Get all trading symbols
app.get('/api/symbols', async (req, res) => {
  try {
    const data = await htxRequest('/v1/common/symbols');
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get ticker for specific symbol
app.get('/api/ticker/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol.toLowerCase();
    const data = await htxRequest(`/market/detail/merged?symbol=${symbol}`);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get all tickers
app.get('/api/tickers', async (req, res) => {
  try {
    const data = await htxRequest('/market/tickers');
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get market depth (order book)
app.get('/api/depth/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol.toLowerCase();
    const type = req.query.type || 'step0'; // step0 to step5
    const data = await htxRequest(`/market/depth?symbol=${symbol}&type=${type}`);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get recent trades
app.get('/api/trades/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol.toLowerCase();
    const size = req.query.size || 100;
    const data = await htxRequest(`/market/history/trade?symbol=${symbol}&size=${size}`);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get candlestick/kline data
app.get('/api/kline/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol.toLowerCase();
    const period = req.query.period || '1day'; // 1min, 5min, 15min, 30min, 60min, 4hour, 1day, 1week, 1mon, 1year
    const size = req.query.size || 150;
    const data = await htxRequest(`/market/history/kline?symbol=${symbol}&period=${period}&size=${size}`);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get market status
app.get('/api/market-status', async (req, res) => {
  try {
    const data = await htxRequest('/v2/market-status');
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get 24hr statistics for a symbol
app.get('/api/stats/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol.toLowerCase();
    const data = await htxRequest(`/market/detail?symbol=${symbol}`);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==================== TRADING API ROUTES ====================

// Account routes
app.get('/api/trading/account/:id', TradingController.getAccount);
app.put('/api/trading/account/:id/balance', TradingController.updateAccountBalance);

// Trade routes
app.post('/api/trading/trades', TradingController.createTrade);
app.get('/api/trading/trades', TradingController.getAllTrades);
app.get('/api/trading/trades/:id', TradingController.getTrade);
app.delete('/api/trading/trades/:id', TradingController.deleteTrade);

// Portfolio routes
app.get('/api/trading/portfolio', TradingController.getPortfolio);
app.put('/api/trading/portfolio/update-values', TradingController.updatePortfolioValues);

// Order routes
app.post('/api/trading/orders', TradingController.createOrder);
app.get('/api/trading/orders', TradingController.getAllOrders);
app.delete('/api/trading/orders/:id', TradingController.cancelOrder);

// Analytics routes
app.get('/api/trading/summary', TradingController.getTradeSummary);
app.get('/api/trading/profit-loss', TradingController.getProfitLoss);
app.get('/api/trading/statistics', TradingController.getStatistics);

// Utility routes
app.delete('/api/trading/clear-all', TradingController.clearAllData);

// ==================== OPENAI API ROUTES ====================

// Check if OpenAI is configured
app.get('/api/ai/status', (req, res) => {
  res.json({
    success: true,
    configured: openAIService.isConfigured(),
    model: openAIService.defaultModel
  });
});

// Analyze market data
app.post('/api/ai/analyze-market', async (req, res) => {
  try {
    const { marketData, question } = req.body;
    
    if (!marketData) {
      return res.status(400).json({ error: 'Market data required' });
    }

    const result = await openAIService.analyzeMarket(marketData, question);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get trading advice
app.post('/api/ai/trading-advice', async (req, res) => {
  try {
    const { portfolio, marketConditions } = req.body;
    
    if (!portfolio || !marketConditions) {
      return res.status(400).json({ error: 'Portfolio and market conditions required' });
    }

    const result = await openAIService.getTradingAdvice(portfolio, marketConditions);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Summarize transactions
app.post('/api/ai/summarize-transactions', async (req, res) => {
  try {
    const { transactions } = req.body;
    
    if (!transactions || !Array.isArray(transactions)) {
      return res.status(400).json({ error: 'Transactions array required' });
    }

    const result = await openAIService.summarizeTransactions(transactions);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Analyze candlestick patterns
app.post('/api/ai/analyze-candlesticks', async (req, res) => {
  try {
    const { candlestickData, symbol, period } = req.body;
    
    if (!candlestickData || !symbol || !period) {
      return res.status(400).json({ error: 'Candlestick data, symbol, and period required' });
    }

    const result = await openAIService.analyzeCandlesticks(candlestickData, symbol, period);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Ask a general question
app.post('/api/ai/ask', async (req, res) => {
  try {
    const { question, context } = req.body;
    
    if (!question) {
      return res.status(400).json({ error: 'Question required' });
    }

    const result = await openAIService.askQuestion(question, context);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// General chat endpoint
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { messages, options } = req.body;
    
    if (!messages) {
      return res.status(400).json({ error: 'Messages required' });
    }

    const result = await openAIService.chat(messages, options);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==================== AI TRADING AUTOMATION ROUTES ====================

// Run AI analysis on current market data
app.post('/api/ai-trading/analyze', async (req, res) => {
  try {
    const { candlestickData, currentPrice, symbol } = req.body;
    
    if (!candlestickData || !currentPrice) {
      return res.status(400).json({ error: 'Candlestick data and current price required' });
    }

    // Set symbol if provided
    if (symbol) {
      aiTradingService.defaultSymbol = symbol.toLowerCase();
    }

    const result = await aiTradingService.runAnalysis(candlestickData, currentPrice);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get all trading signals
app.get('/api/ai-trading/signals', (req, res) => {
  try {
    const status = req.query.status;
    const limit = parseInt(req.query.limit) || 50;
    
    let query = 'SELECT * FROM trading_signals';
    const params = [];
    
    if (status) {
      query += ' WHERE status = ?';
      params.push(status);
    }
    
    query += ' ORDER BY created_at DESC LIMIT ?';
    params.push(limit);
    
    const signals = db.prepare(query).all(...params);
    
    res.json({
      success: true,
      count: signals.length,
      data: signals
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get specific signal
app.get('/api/ai-trading/signals/:id', (req, res) => {
  try {
    const signal = db.prepare('SELECT * FROM trading_signals WHERE id = ?').get(req.params.id);
    
    if (!signal) {
      return res.status(404).json({ error: 'Signal not found' });
    }
    
    res.json({
      success: true,
      data: signal
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Execute a pending signal manually
app.post('/api/ai-trading/signals/:id/execute', async (req, res) => {
  try {
    const signalId = parseInt(req.params.id);
    const { currentPrice } = req.body;
    
    if (!currentPrice) {
      return res.status(400).json({ error: 'Current price required' });
    }
    
    const result = await aiTradingService.executeSignal(signalId, currentPrice);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Cancel a pending signal
app.delete('/api/ai-trading/signals/:id', (req, res) => {
  try {
    const signalId = parseInt(req.params.id);
    aiTradingService.cancelSignal(signalId);
    
    res.json({
      success: true,
      message: 'Signal cancelled'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get current balances and holdings
app.get('/api/ai-trading/balances', (req, res) => {
  try {
    const symbol = req.query.symbol || 'eth';
    const balance = aiTradingService.getCurrentBalance();
    const holdings = aiTradingService.getHoldings(symbol.toUpperCase());
    
    res.json({
      success: true,
      data: {
        usdtBalance: balance,
        holdings: {
          symbol: symbol.toUpperCase(),
          amount: holdings.amount,
          averagePrice: holdings.averagePrice,
          currentValue: holdings.currentValue
        }
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get trading statistics
app.get('/api/ai-trading/statistics', (req, res) => {
  try {
    const stats = db.prepare(`
      SELECT 
        COUNT(*) as total_signals,
        SUM(CASE WHEN signal_type = 'buy' THEN 1 ELSE 0 END) as buy_signals,
        SUM(CASE WHEN signal_type = 'sell' THEN 1 ELSE 0 END) as sell_signals,
        SUM(CASE WHEN signal_type = 'hold' THEN 1 ELSE 0 END) as hold_signals,
        SUM(CASE WHEN status = 'executed' THEN 1 ELSE 0 END) as executed,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled,
        AVG(confidence) as avg_confidence,
        MAX(created_at) as last_signal
      FROM trading_signals
    `).get();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==================== AUTO-TRADING CONTROL ====================

// Start auto-trading
app.post('/api/ai-trading/start', (req, res) => {
  try {
    const result = aiTradingService.start();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Stop auto-trading
app.post('/api/ai-trading/stop', (req, res) => {
  try {
    const result = aiTradingService.stop();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get auto-trading status
app.get('/api/ai-trading/status', (req, res) => {
  try {
    const status = aiTradingService.getStatus();
    res.json({
      success: true,
      data: status
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update auto-trading configuration
app.put('/api/ai-trading/config', (req, res) => {
  try {
    const result = aiTradingService.updateConfig(req.body);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Debug endpoint - check auto-trading health
app.get('/api/ai-trading/debug', (req, res) => {
  try {
    const status = aiTradingService.getStatus();
    
    const debugInfo = {
      autoTrading: {
        isRunning: status.isRunning,
        lastPrice: status.lastPrice,
        lastAnalysisTime: status.lastAnalysisTime,
        timeSinceLastAnalysis: status.timeSinceLastAnalysis,
        priceUpdatesReceived: status.lastPrice !== null
      },
      openAI: {
        configured: openAIService.isConfigured(),
        model: openAIService.defaultModel
      },
      webSocket: {
        connected: htxWsConnection && htxWsConnection.readyState === WebSocket.OPEN,
        subscriptions: subscriptions.size,
        activeSubscriptions: Array.from(subscriptions).map(sub => sub.sub),
        tradingTimeframe: '1min',
        autoTradingSubscriptions: [
          `market.${aiTradingService.defaultSymbol}.kline.1min`,
          `market.${aiTradingService.defaultSymbol}.detail`
        ]
      },
      triggers: {
        lastCandleTimestamp: status.timeframe.lastCandleTime,
        nextCandleEstimate: status.timeframe.nextCandleEstimate,
        pendingTriggers: status.pendingTriggers.length,
        consecutiveHolds: status.consecutiveHolds
      },
      recentSignals: db.prepare('SELECT COUNT(*) as count FROM trading_signals').get(),
      checklist: []
    };

    // Add checklist items
    if (!status.isRunning) {
      debugInfo.checklist.push('❌ Auto-trading is NOT STARTED - Click "Start Auto-Trading"');
    } else {
      debugInfo.checklist.push('✅ Auto-trading is running');
    }

    if (!openAIService.isConfigured()) {
      debugInfo.checklist.push('❌ OpenAI API key NOT configured - Check .env file');
    } else {
      debugInfo.checklist.push('✅ OpenAI configured');
    }

    if (!htxWsConnection || htxWsConnection.readyState !== WebSocket.OPEN) {
      debugInfo.checklist.push('❌ WebSocket NOT connected - Restart server');
    } else {
      debugInfo.checklist.push('✅ WebSocket connected');
    }

    if (subscriptions.size === 0) {
      debugInfo.checklist.push('⚠️ No WebSocket subscriptions - Open the main chart page');
    } else {
      debugInfo.checklist.push(`✅ ${subscriptions.size} WebSocket subscriptions active`);
    }

    if (!status.lastPrice) {
      debugInfo.checklist.push('⚠️ No price updates received yet - Wait a few seconds');
    } else {
      debugInfo.checklist.push(`✅ Receiving price updates (Last: $${status.lastPrice})`);
    }

    // Check if 1min kline subscription exists
    const has1minSub = Array.from(subscriptions).some(sub => 
      sub.sub && sub.sub.includes('.kline.1min')
    );
    
    if (has1minSub) {
      debugInfo.checklist.push('✅ 1-minute kline subscription active');
    } else {
      debugInfo.checklist.push('⚠️ 1-minute kline not subscribed - Restart server');
    }

    res.json({
      success: true,
      data: debugInfo
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

// Start server
server.listen(PORT, () => {
  console.log(`HTX Market Data WebSocket server running on port ${PORT}`);
  console.log(`Visit http://localhost:${PORT} for the dashboard`);
  console.log(`WebSocket available at ws://localhost:${PORT}`);
});

module.exports = app;

