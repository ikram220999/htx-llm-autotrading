# AI Trading Automation System

Complete guide for the AI-powered automated trading system with balance verification and safety checks.

## 🎯 Overview

This system analyzes 15-minute candlestick data using OpenAI's GPT models to make automated trading decisions. Every trade is validated against current balances before execution.

## 🏗️ Architecture

### Components

1. **Database Layer** (`database.js`)
   - `trading_signals` table - Stores all AI trading recommendations
   - Tracks signal status (pending/executed/cancelled/expired)

2. **AI Trading Service** (`aiTrading.js`)
   - Analyzes market data with AI
   - Verifies balances before trades
   - Executes trades with safety checks
   - Updates portfolio after execution

3. **API Endpoints** (`index.js`)
   - Trigger analysis
   - View signals
   - Execute/cancel signals
   - Get statistics

4. **Dashboard UI** (`ai-trading.html`)
   - Monitor balances
   - Trigger analysis
   - Review pending signals
   - Execute/cancel manually

## 📊 Database Schema

### trading_signals Table

```sql
CREATE TABLE trading_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL DEFAULT 1,
  symbol TEXT NOT NULL,                    -- ETH, BTC, etc.
  signal_type TEXT NOT NULL,               -- buy, sell, hold
  confidence REAL DEFAULT 0,               -- 0.0 to 1.0
  current_price REAL NOT NULL,             -- Price at analysis time
  trigger_price REAL,                      -- Recommended entry price
  target_price REAL,                       -- Take profit price
  stop_loss REAL,                          -- Stop loss price
  suggested_amount REAL,                   -- Suggested trade size
  analysis TEXT,                           -- AI reasoning
  market_data TEXT,                        -- JSON of market data
  status TEXT DEFAULT 'pending',           -- pending/executed/cancelled/expired
  executed_trade_id INTEGER,               -- Reference to trade if executed
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  executed_at DATETIME
);
```

## 🔄 How It Works

### 1. Analysis Flow

```
15-min data → AI Analysis → Generate Signal → Store in DB → Check Confidence
                                                                    ↓
                                                        ≥70%? → Auto Execute
                                                        <70%? → Manual Review
```

### 2. Trade Execution Flow

```
Signal → Get Current Balances → Verify Sufficient Funds → Execute Trade
                                           ↓                     ↓
                                      Insufficient         Update Balances
                                           ↓                     ↓
                                      Mark Cancelled      Update Portfolio
                                                               ↓
                                                          Mark Executed
```

### 3. Balance Verification

**For BUY Orders:**
```javascript
Required: amount × price = total cost
Check: USDT balance >= total cost
```

**For SELL Orders:**
```javascript
Required: amount of crypto to sell
Check: Holdings >= amount
```

## 🚀 Usage

### Step 1: Set Up OpenAI

```bash
# Create .env file
OPENAI_API_KEY=sk-your-key-here
PORT=3000
```

### Step 2: Start Server

```bash
npm install
npm start
```

### Step 3: Access Dashboard

Open: `http://localhost:3000/ai-trading.html`

### Step 4: Run Analysis

1. Click "🔍 Analyze Current Market"
2. AI will analyze 15-minute data
3. Signal is generated and stored
4. If confidence ≥70%, trade executes automatically
5. If confidence <70%, signal waits for manual approval

## 📡 API Reference

### Run AI Analysis

```http
POST /api/ai-trading/analyze
Content-Type: application/json

{
  "candlestickData": [...],  // Array of OHLCV data
  "currentPrice": 3400,      // Current market price
  "symbol": "ethusdt"        // Trading pair
}
```

**Response:**
```json
{
  "success": true,
  "signalId": 123,
  "recommendation": {
    "action": "buy",
    "confidence": 0.85,
    "triggerPrice": 3395,
    "targetPrice": 3450,
    "stopLoss": 3360,
    "suggestedAmount": 0.5,
    "reasoning": "Strong bullish momentum..."
  },
  "executionResult": {
    "success": true,
    "tradeId": 456,
    "message": "BUY executed: 0.5 ETH @ $3400"
  }
}
```

### Get All Signals

```http
GET /api/ai-trading/signals?status=pending&limit=50
```

**Response:**
```json
{
  "success": true,
  "count": 5,
  "data": [
    {
      "id": 123,
      "symbol": "ETH",
      "signal_type": "buy",
      "confidence": 0.85,
      "current_price": 3400,
      "trigger_price": 3395,
      "status": "pending",
      "created_at": "2024-01-01T12:00:00Z"
    }
  ]
}
```

### Execute Signal Manually

```http
POST /api/ai-trading/signals/123/execute
Content-Type: application/json

{
  "currentPrice": 3400
}
```

**Response:**
```json
{
  "success": true,
  "tradeId": 456,
  "newBalance": 9500.00,
  "newHoldings": 2.5,
  "message": "BUY executed: 0.5 ETH @ $3400"
}
```

### Cancel Signal

```http
DELETE /api/ai-trading/signals/123
```

### Get Balances

```http
GET /api/ai-trading/balances?symbol=eth
```

**Response:**
```json
{
  "success": true,
  "data": {
    "usdtBalance": 10000.00,
    "holdings": {
      "symbol": "ETH",
      "amount": 2.5,
      "averagePrice": 3200,
      "currentValue": 8500
    }
  }
}
```

### Get Statistics

```http
GET /api/ai-trading/statistics
```

**Response:**
```json
{
  "success": true,
  "data": {
    "total_signals": 100,
    "buy_signals": 45,
    "sell_signals": 35,
    "hold_signals": 20,
    "executed": 60,
    "pending": 5,
    "cancelled": 35,
    "avg_confidence": 0.72
  }
}
```

## 🛡️ Safety Features

### 1. Balance Verification

**Before EVERY trade:**
- ✅ Check current USDT balance
- ✅ Check current crypto holdings
- ✅ Verify sufficient funds
- ✅ Cancel if insufficient

### 2. Confidence Threshold

- Only auto-execute if confidence ≥ 70%
- Lower confidence signals require manual approval
- Prevents impulsive trades

### 3. Database Transactions

```javascript
// Atomic operation - all or nothing
db.transaction(() => {
  1. Insert trade
  2. Update balance
  3. Update portfolio
  4. Mark signal executed
});
```

### 4. Price Tolerance

- Checks if current price matches trigger price
- 1% tolerance for execution
- Prevents execution at unfavorable prices

### 5. Real-time Balance Display

```javascript
console.log(`💰 Current Balance: $${balance.toFixed(2)}`);
console.log(`🪙 Current Holdings: ${holdings} ETH`);
```

## 🎛️ Configuration

### AI Settings

```javascript
// In aiTrading.js
{
  intervalMinutes: 15,          // Analysis frequency
  accountId: 1,                 // Account to trade with
  defaultSymbol: 'ethusdt',     // Default trading pair
  autoExecuteThreshold: 0.7     // Confidence for auto-execution
}
```

### OpenAI Settings

```javascript
// In openai.js
{
  model: 'gpt-4o-mini',         // Fast and cost-effective
  temperature: 0.3,             // Low for consistent decisions
  maxTokens: 500                // Limit response length
}
```

## 📈 Trading Strategies

### Buy Signal Criteria
- Strong upward momentum
- Breaking resistance levels
- High volume confirmation
- Bullish candlestick patterns

### Sell Signal Criteria
- Downward momentum
- Overbought indicators
- Profit-taking opportunity
- Risk management

### Hold Signal Criteria
- Uncertain market conditions
- Sideways movement
- Waiting for clearer signals
- Risk preservation

## 🔍 Monitoring

### Dashboard Features

1. **Real-time Balances**
   - USDT balance
   - Crypto holdings
   - Average entry price

2. **Statistics**
   - Total signals generated
   - Execution rate
   - Average confidence

3. **Pending Signals**
   - Review before execution
   - Execute or cancel manually

4. **Signal History**
   - All past signals
   - Status tracking
   - Performance analysis

## ⚠️ Important Warnings

### 1. Risk Disclaimer

```
⚠️ AUTOMATED TRADING IS RISKY
- Past performance ≠ future results
- AI can make mistakes
- Market conditions change rapidly
- Only trade what you can afford to lose
```

### 2. Testing Recommendations

```bash
# Always test with small amounts first
1. Start with $100-500 USDT
2. Monitor for 1-2 weeks
3. Review signal quality
4. Adjust confidence threshold
5. Scale up gradually
```

### 3. Monitoring Required

```
🔔 Monitor regularly:
- Check balance updates
- Review executed trades
- Cancel suspicious signals
- Adjust strategy as needed
```

## 🐛 Troubleshooting

### Signal Not Executing

**Check:**
1. Confidence level (must be ≥70%)
2. Current balance (must be sufficient)
3. Price tolerance (within 1% of trigger)
4. Signal status (must be 'pending')

**Console logs:**
```javascript
💰 Current Balance: $10000.00
🪙 Current Holdings: 2.5000 ETH
⚡ High confidence signal - attempting auto-execution...
✅ Trade executed! Trade ID: 123
```

### Insufficient Balance Error

```javascript
❌ Balance verification failed: 
   Insufficient balance. Need: $5000.00, Have: $4500.00
```

**Solution:** Add more USDT or adjust trade size

### AI Analysis Failed

```javascript
❌ Analysis failed: OpenAI API key not configured
```

**Solution:** Check `.env` file has valid `OPENAI_API_KEY`

## 📊 Example Workflow

### Scenario: Automated Buy Signal

```
1. System analyzes 15-min ETH/USDT data
   Current Price: $3,400
   USDT Balance: $10,000
   ETH Holdings: 0

2. AI generates signal:
   Action: BUY
   Confidence: 85%
   Amount: 1.0 ETH
   Trigger: $3,400
   Target: $3,500
   Stop Loss: $3,300

3. Balance verification:
   Required: 1.0 × $3,400 = $3,400
   Available: $10,000
   ✅ Sufficient funds

4. Execute trade:
   Buy 1.0 ETH @ $3,400
   New USDT Balance: $6,600
   New ETH Holdings: 1.0

5. Update database:
   Signal marked as 'executed'
   Trade recorded
   Portfolio updated
```

## 🔐 Security Best Practices

1. **Environment Variables**
   ```bash
   # Never commit .env file
   echo ".env" >> .gitignore
   ```

2. **API Key Protection**
   ```javascript
   // Store API key securely
   OPENAI_API_KEY=sk-...
   ```

3. **Rate Limiting**
   - Limit analysis frequency
   - Prevent API abuse
   - Monitor costs

4. **Access Control**
   - Restrict dashboard access
   - Implement authentication
   - Log all actions

## 💰 Cost Management

### OpenAI Costs (GPT-4o-mini)

**Per Analysis:**
- Input tokens: ~500 tokens
- Output tokens: ~200 tokens
- Cost: ~$0.0005 per analysis

**Daily Costs (96 analyses/day):**
- 15-min intervals = 96 analyses
- Daily cost: ~$0.05
- Monthly cost: ~$1.50

**Tips to Reduce Costs:**
1. Increase analysis interval (30min, 1hour)
2. Use cached market data
3. Limit candlestick data sent
4. Monitor token usage

## 📚 Additional Resources

- [OpenAI Setup Guide](./OPENAI_SETUP.md)
- [Trading API Documentation](./API_DOCS.md)
- [Database Schema](./database.js)
- [AI Trading Service](./aiTrading.js)

## 🎓 Next Steps

1. ✅ Set up OpenAI API key
2. ✅ Test with small amounts
3. ✅ Monitor signal quality
4. ✅ Adjust confidence threshold
5. ✅ Review trade history
6. ✅ Scale up gradually

---

**Remember:** This is an automated system that makes real trades with real money. Always monitor it carefully and never invest more than you can afford to lose!

