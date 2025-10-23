# 🤖 Auto-Execution Guide

## Overview
The AI Trading Bot now has **intelligent auto-execution** that automatically buys and sells based on configurable rules and AI confidence levels.

---

## 🎯 Key Features

### **1. Smart Auto-Buy**
- Only buys when price is **falling** (buy the dip, not chase pumps!)
- Requires **75% confidence** by default (conservative)
- Respects money management rules (max 3% risk per trade)
- Prevents overtrading (minimum 2 minutes between trades)

### **2. Aggressive Auto-Sell**
- **ALWAYS sells** when profit ≥ 0.5% (lock gains!)
- **ALWAYS sells** when loss ≤ -1.5% (stop loss!)
- Requires only **65% confidence** for other sells (easier to exit)
- Prioritizes profit-taking over holding

### **3. Safety Features**
- ✅ **Prevents buying when already holding** position
- ✅ **Prevents selling when no holdings**
- ✅ **Minimum time between trades** (prevents overtrading)
- ✅ **Balance verification** before every trade
- ✅ **Hard rules override AI** (forced profit/loss levels)

---

## ⚙️ Configuration

### Default Settings (Conservative)
```javascript
{
  autoExecutionEnabled: true,      // Master switch
  autoExecuteBuy: true,            // Auto-execute buys
  autoExecuteSell: true,           // Auto-execute sells
  minBuyConfidence: 0.75,          // 75% confidence for auto-buy
  minSellConfidence: 0.65,         // 65% confidence for auto-sell
  autoBuyOnDipOnly: true,          // Only buy when price falling
  autoSellProfitThreshold: 0.5,    // Auto-sell at ≥0.5% profit
  autoSellLossThreshold: -1.5,     // Auto-sell at ≤-1.5% loss
  minTimeBetweenTrades: 120        // 2 minutes (120 seconds)
}
```

### How to Update Settings

**Via API:**
```bash
curl -X PUT http://localhost:3000/api/ai-trading/config \
  -H "Content-Type: application/json" \
  -d '{
    "autoExecutionEnabled": true,
    "minBuyConfidence": 0.8,
    "autoSellProfitThreshold": 0.7
  }'
```

**Via Frontend:**
The settings are exposed in the status endpoint and can be updated through the UI.

---

## 📊 Auto-Execution Logic

### **AUTO-BUY Decision Tree**
```
1. Is auto-execution enabled? NO → Manual Review
   ↓ YES
2. Is auto-buy enabled? NO → Manual Review
   ↓ YES
3. Is price falling? NO → Manual Review (only buy dips!)
   ↓ YES
4. Is confidence ≥ 75%? NO → Manual Review
   ↓ YES
5. Did we trade in last 2 min? YES → Wait
   ↓ NO
✅ AUTO-BUY EXECUTED!
```

### **AUTO-SELL Decision Tree**
```
1. Is auto-execution enabled? NO → Manual Review
   ↓ YES
2. Is auto-sell enabled? NO → Manual Review
   ↓ YES
3. Check Profit/Loss:
   
   IF profit ≥ 0.5% → ✅ AUTO-SELL (take profit!)
   IF loss ≤ -1.5% → ⚠️ AUTO-SELL (stop loss!)
   IF confidence ≥ 65% → ✅ AUTO-SELL (high confidence)
   
   ELSE → Manual Review
   
4. Did we trade in last 2 min? YES → Wait
   ↓ NO
✅ AUTO-SELL EXECUTED!
```

---

## 🎚️ Recommended Settings by Strategy

### **Conservative (Safer, Fewer Trades)**
```javascript
{
  minBuyConfidence: 0.80,          // Very high confidence only
  minSellConfidence: 0.70,         // High confidence sells
  autoSellProfitThreshold: 0.8,    // Wait for 0.8% profit
  autoSellLossThreshold: -1.0,     // Tight stop loss at -1%
  minTimeBetweenTrades: 300        // 5 minutes between trades
}
```

### **Balanced (Default)**
```javascript
{
  minBuyConfidence: 0.75,
  minSellConfidence: 0.65,
  autoSellProfitThreshold: 0.5,
  autoSellLossThreshold: -1.5,
  minTimeBetweenTrades: 120
}
```

### **Aggressive (More Trades, Higher Risk)**
```javascript
{
  minBuyConfidence: 0.70,          // Lower confidence = more buys
  minSellConfidence: 0.60,         // More sells
  autoSellProfitThreshold: 0.3,    // Quick profits at 0.3%
  autoSellLossThreshold: -2.0,     // Wider stop loss
  minTimeBetweenTrades: 60         // 1 minute between trades
}
```

### **Scalping (Very Fast, High Volume)**
```javascript
{
  minBuyConfidence: 0.65,
  minSellConfidence: 0.55,
  autoSellProfitThreshold: 0.2,    // Very quick profits
  autoSellLossThreshold: -1.0,     // Tight stop
  minTimeBetweenTrades: 30         // 30 seconds (minimum)
}
```

---

## 📝 Console Output Examples

### Auto-Buy Executed
```
⚡ ✅ AUTO-BUY: High confidence (78%) + Price dipping
💰 Executing: BUY 0.0285 ETH @ $2650.25
✅ Trade executed successfully!
```

### Auto-Sell Profit
```
⚡ ✅ AUTO-SELL PROFIT: 0.82% gain (≥0.5% target)
💰 Executing: SELL 0.0285 ETH @ $2671.98
✅ Trade executed successfully!
```

### Auto-Sell Stop Loss
```
⚡ ⚠️ AUTO-SELL STOP-LOSS: -1.68% loss (≤-1.5% limit)
💰 Executing: SELL 0.0285 ETH @ $2605.12
✅ Trade executed successfully!
```

### Manual Review (Not Auto-Executed)
```
📋 Signal stored for manual review
   Reason: Buy confidence too low (68% < 75%)
   Action: BUY | Confidence: 68%
```

---

## 🔧 Troubleshooting

### Bot Not Auto-Buying?
1. ✅ Check if auto-execution is enabled: `autoExecutionEnabled: true`
2. ✅ Check if auto-buy is enabled: `autoExecuteBuy: true`
3. ✅ Is price falling? Bot only auto-buys on dips if `autoBuyOnDipOnly: true`
4. ✅ Is confidence high enough? Must be ≥ `minBuyConfidence`
5. ✅ Check last trade time (wait at least `minTimeBetweenTrades` seconds)

### Bot Not Auto-Selling?
1. ✅ Check if auto-sell is enabled: `autoExecuteSell: true`
2. ✅ Do you have a position? Can't sell if holdings = 0
3. ✅ Check profit/loss - it auto-sells at thresholds
4. ✅ Check confidence level vs `minSellConfidence`

### Too Many Trades?
- Increase `minBuyConfidence` (e.g., 0.85)
- Increase `minTimeBetweenTrades` (e.g., 300 seconds)
- Enable `autoBuyOnDipOnly: true`

### Not Enough Trades?
- Decrease `minBuyConfidence` (e.g., 0.65)
- Decrease `autoSellProfitThreshold` (e.g., 0.3%)
- Decrease `minTimeBetweenTrades` (e.g., 60 seconds)

---

## 🎯 Best Practices

1. **Start Conservative** - Use high confidence thresholds initially
2. **Monitor First Session** - Watch how it trades for 1-2 hours before leaving it
3. **Set Realistic Targets** - 0.5-1% profits are excellent for scalping
4. **Use Stop Losses** - Always have `autoSellLossThreshold` set (e.g., -1.5%)
5. **Prevent Overtrading** - Keep `minTimeBetweenTrades` at least 60 seconds
6. **Only Buy Dips** - Keep `autoBuyOnDipOnly: true` to avoid chasing

---

## 📊 Monitoring

Check status endpoint to see current settings:
```bash
curl http://localhost:3000/api/ai-trading/status
```

Response includes:
```json
{
  "autoExecution": {
    "enabled": true,
    "autoBuy": true,
    "autoSell": true,
    "minBuyConfidence": 0.75,
    "minSellConfidence": 0.65,
    "autoSellProfitThreshold": 0.5,
    "autoSellLossThreshold": -1.5,
    "minTimeBetweenTrades": 120,
    "lastTradeTime": "2025-01-15T10:30:45.123Z"
  }
}
```

---

## 🚀 Quick Start

1. **Start the bot:**
   ```bash
   POST /api/ai-trading/start
   ```

2. **Monitor console output** - You'll see auto-execution decisions in real-time

3. **Adjust settings** as needed based on performance

4. **Let it run!** The bot will:
   - Buy when price dips (with high confidence)
   - Sell when profitable (≥0.5%)
   - Stop loss automatically (≤-1.5%)

---

## ⚠️ Important Notes

- ✅ **Hard Rules Override AI** - Profit/loss thresholds always execute
- ✅ **Can't Buy Twice** - Bot blocks buying when already holding
- ✅ **Balance Checked** - Every trade verifies sufficient funds
- ✅ **Overtrading Protection** - Minimum time between trades enforced
- ⚠️ **Test First** - Start with small amounts to verify behavior

---

**Happy Trading! 🚀**

