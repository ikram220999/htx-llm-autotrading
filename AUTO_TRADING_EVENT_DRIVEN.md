# 🤖 Event-Driven Auto-Trading System

## 🎯 How It Works

Instead of checking at fixed intervals (which can miss important price movements), this system uses **intelligent event-driven triggers**:

```
WebSocket Price Update → Check Triggers → Should Analyze? → Run AI Analysis → Execute Trade
          ↓                     ↓                ↓
    Track Price          Calculate Change    Smart Decision
```

## 📊 Smart Triggers

### 1. Price Change Trigger (Default: 1.5%)
```javascript
If price changes ≥1.5% since last analysis → ANALYZE NOW
```

### 2. Volatility Adaptation
```javascript
High volatility detected (>3% recent change)
  → Lower threshold to 1.05% for faster response
  
Low volatility detected
  → Keep threshold at 1.5% to avoid overtrading
```

### 3. Trigger Price Reached
```javascript
Previous AI signal said "buy at $3,400"
Current price reaches $3,400 (±0.5%)
  → ANALYZE NOW
```

### 4. Time-Based Safety
```javascript
Minimum: 5 minutes between analyses (avoid spam)
Maximum: 30 minutes without analysis (ensure monitoring)
```

### 5. Consecutive Holds
```javascript
If AI said "hold" 3+ times in a row
  → Reduce analysis frequency (wait 10+ min instead of 5)
  → Market isn't giving clear signals, be patient
```

## 🚀 Usage

### Start Auto-Trading

**Dashboard:**
```
1. Open http://localhost:3000/ai-trading.html
2. Click "▶️ Start Auto-Trading"
3. System starts monitoring real-time prices
```

**API:**
```bash
curl -X POST http://localhost:3000/api/ai-trading/start
```

**Response:**
```json
{
  "success": true,
  "message": "Auto-trading started",
  "config": {
    "priceChangeThreshold": 0.015,
    "minInterval": 300000,
    "maxInterval": 1800000
  }
}
```

### Stop Auto-Trading

**Dashboard:**
```
Click "⏹️ Stop Auto-Trading"
```

**API:**
```bash
curl -X POST http://localhost:3000/api/ai-trading/stop
```

### Check Status

**API:**
```bash
curl http://localhost:3000/api/ai-trading/status
```

**Response:**
```json
{
  "success": true,
  "data": {
    "isRunning": true,
    "lastPrice": 3425.50,
    "lastAnalysisTime": "2024-01-01T12:00:00Z",
    "lastAnalysisPrice": 3400.00,
    "timeSinceLastAnalysis": 180,
    "consecutiveHolds": 1,
    "currentVolatility": 0.018,
    "pendingTriggers": [
      {
        "signalId": 123,
        "triggerPrice": 3450.00
      }
    ],
    "config": {
      "priceChangeThreshold": 0.015,
      "minInterval": 5,
      "maxInterval": 30,
      "volatilityThreshold": 0.03
    }
  }
}
```

## 📈 Example Flow

### Scenario: Price Surge

```
12:00 - Auto-trading started
        Price: $3,400
        ✅ Initial analysis triggered

12:05 - Price: $3,405 (+0.15%)
        ⏸️  Not enough change, waiting...

12:08 - Price: $3,455 (+1.62% from $3,400)
        🎯 TRIGGER: Price changed 1.62%
        🤖 AI Analysis: BUY signal (85% confidence)
        ⚡ Auto-executed: Buy 0.5 ETH @ $3,455
        💰 Balance updated
        📊 Tracking trigger: $3,455

12:10 - Price: $3,460 (+0.14% from last)
        ⏸️  Not enough change, waiting...

12:15 - Price: $3,465 (+0.29% from last)
        ⏸️  Only 7 min since last analysis (min 5), waiting...

12:35 - Price: $3,470 (+0.43% from last)
        🎯 TRIGGER: Maximum time reached (30min)
        🤖 AI Analysis: HOLD signal (60% confidence)
        📋 Signal stored, no trade

12:40 - Price: $3,480 (+0.29% from last)
        ⏸️  Too soon + consecutive hold, waiting...
```

## ⚙️ Configuration

### Update Thresholds

**API:**
```bash
curl -X PUT http://localhost:3000/api/ai-trading/config \
  -H "Content-Type: application/json" \
  -d '{
    "priceChangeThreshold": 0.02,
    "minInterval": 3,
    "maxInterval": 20,
    "volatilityThreshold": 0.025
  }'
```

### Configuration Options

| Parameter | Default | Description |
|-----------|---------|-------------|
| `priceChangeThreshold` | 0.015 (1.5%) | Price change % to trigger analysis |
| `minInterval` | 5 (minutes) | Minimum time between analyses |
| `maxInterval` | 30 (minutes) | Maximum time without analysis |
| `volatilityThreshold` | 0.03 (3%) | When to adjust sensitivity |

## 🛡️ Safety Features

### 1. Rate Limiting
```javascript
✓ Minimum 5 minutes between analyses
✓ Prevents analysis spam
✓ Reduces OpenAI API costs
```

### 2. Balance Verification
```javascript
✓ EVERY trade checks balance first
✓ Cancels if insufficient funds
✓ Updates balances atomically
```

### 3. Volatility Adaptation
```javascript
✓ High volatility = more sensitive (1.05%)
✓ Low volatility = standard (1.5%)
✓ Adapts to market conditions
```

### 4. Consecutive Hold Protection
```javascript
✓ After 3+ holds, reduce frequency
✓ Market not ready = be patient
✓ Saves API costs
```

## 📊 Benefits vs Fixed Intervals

### Fixed Intervals (❌ Old Way)
```
Check every 15 minutes regardless of:
- Price might surge 5% in 10 minutes → MISSED
- Price might be stable for hours → WASTED CHECKS
- Market might be volatile → NOT ADAPTED
```

### Event-Driven (✅ New Way)
```
✅ Reacts to 1.5% price changes immediately
✅ Waits patiently when stable
✅ Adapts to volatility
✅ Tracks trigger prices from previous signals
✅ Reduces unnecessary API calls
✅ Never misses significant movements
```

## 🔍 Monitoring

### Console Logs

**When Analysis is Triggered:**
```
🎯 TRIGGER: Price changed 1.62% (threshold: 1.50%)
💵 Price: $3455.50

🔄 Starting AI trading analysis...
⏰ Time: 1/1/2024, 12:08:00
💵 Current Balance: $9,500.00
🪙 Current Holdings: 0.5000 ETH

📊 Analyzing market data with AI...
🎯 AI Recommendation: {action: 'buy', confidence: 0.85, ...}
💾 Signal stored: BUY at $3455.5

⚡ High confidence signal - attempting auto-execution...
⚡ Executing BUY signal...
✅ Trade executed! Trade ID: 123
💰 New USDT Balance: $7,772.25
🪙 New ETH Holdings: 1.0000
```

**When Waiting:**
```
⏸️  Waiting... Not enough change (only 0.3%)
⏸️  Waiting... Too soon (min 5min)
⏸️  Waiting... Multiple holds - waiting longer
```

### Dashboard Real-Time Display

Shows:
- ✅ Running status
- 💵 Last price
- ⏱️ Time since last analysis
- 📊 Current volatility
- 📋 Trigger prices being tracked
- 🎯 Configuration settings

## 💰 Cost Comparison

### Fixed 15-min Intervals
```
96 analyses per day × $0.0005 = $0.048/day
Monthly: ~$1.44
```

### Event-Driven (Estimated)
```
Stable market: ~20 analyses/day × $0.0005 = $0.01/day
Volatile market: ~50 analyses/day × $0.0005 = $0.025/day
Average monthly: ~$0.50 (66% savings!)
```

## 🎛️ Advanced Usage

### Custom Symbol

```javascript
// In aiTrading.js
aiTradingService.defaultSymbol = 'btcusdt';
```

### Adjust Sensitivity

**More Aggressive (1% trigger):**
```bash
curl -X PUT http://localhost:3000/api/ai-trading/config \
  -d '{"priceChangeThreshold": 0.01}'
```

**More Conservative (2.5% trigger):**
```bash
curl -X PUT http://localhost:3000/api/ai-trading/config \
  -d '{"priceChangeThreshold": 0.025}'
```

### Faster Response (High Frequency)

```bash
curl -X PUT http://localhost:3000/api/ai-trading/config \
  -d '{"minInterval": 3, "maxInterval": 15}'
```

## ⚠️ Important Notes

### 1. WebSocket Connection Required
```
The system needs active WebSocket connection to HTX
If WebSocket disconnects, auto-trading pauses
WebSocket auto-reconnects every 5 seconds
```

### 2. First Analysis
```
First analysis happens immediately on start
This establishes baseline price and conditions
```

### 3. Balance Checks
```
EVERY trade checks balance first
Insufficient funds = signal cancelled
No partial executions
```

### 4. Real-Time Only
```
System only works with real-time WebSocket data
Doesn't work with historical data
Must be connected to live market
```

## 🐛 Troubleshooting

### "Auto-trading not analyzing"

**Check:**
1. Is auto-trading started? (Check status)
2. Is WebSocket connected? (Check console logs)
3. Is price changing enough? (Current: 1.5%)
4. Has minimum time passed? (Current: 5 min)

**Solution:**
```bash
# Check status
curl http://localhost:3000/api/ai-trading/status

# Restart if needed
curl -X POST http://localhost:3000/api/ai-trading/stop
curl -X POST http://localhost:3000/api/ai-trading/start
```

### "Analyzing too frequently"

**Solution:**
```bash
# Increase minimum interval
curl -X PUT http://localhost:3000/api/ai-trading/config \
  -d '{"minInterval": 10}'
```

### "Not analyzing frequently enough"

**Solution:**
```bash
# Decrease price change threshold or max interval
curl -X PUT http://localhost:3000/api/ai-trading/config \
  -d '{"priceChangeThreshold": 0.01, "maxInterval": 20}'
```

## 📚 Summary

**Event-Driven Auto-Trading:**
- ✅ Reacts to real price movements
- ✅ Adapts to volatility
- ✅ Tracks trigger prices
- ✅ Prevents overtrading
- ✅ Reduces costs
- ✅ Never misses opportunities
- ✅ Smart, not scheduled

**Perfect for:**
- Volatile markets (crypto!)
- Cost-conscious traders
- 24/7 monitoring
- Real-time response
- Intelligent automation

---

**Ready to use!** Just click "Start Auto-Trading" and let the system monitor the market smartly! 🚀

