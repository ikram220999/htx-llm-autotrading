# ⚡ 1-Minute Fast Trading Mode

## Overview

The AI trading system is now configured for **1-minute timeframe** - ultra-fast scalping mode! 🚀

## Key Changes

### Timeframe
- **Previous**: 15-minute candles
- **Current**: 1-minute candles ⚡
- **Analysis Speed**: 15x faster!

### Trigger Settings (Optimized for Speed)

| Setting | 15-Min (Old) | 1-Min (New) | Reason |
|---------|--------------|-------------|--------|
| **Primary Trigger** | 15-min candle close | 1-min candle close | Match timeframe |
| **Price Change** | 1.5% | 0.8% | More sensitive |
| **Urgent Change** | 3.0% | 2.0% | Faster response |
| **Min Interval** | 2 minutes | 1 minute | Match candle close |
| **Max Interval** | 30 minutes | 5 minutes | Don't miss opportunities |
| **Volatility** | 3.0% | 2.0% | More sensitive |
| **Candle Buffer** | 30 seconds | 5 seconds | Faster detection |

### WebSocket Subscriptions

```javascript
// Auto-subscribes to:
- market.ethusdt.kline.1min  // Primary trading data
- market.ethusdt.detail       // Price ticker updates
```

### Data Analysis

- **Candle Count**: 100 recent 1-minute candles (was 50 x 15-min)
- **AI Analysis**: Last 20 candles sent to AI
- **Update Frequency**: Every 1 minute (every candle close)

## How 1-Minute Trading Works

### Candle Close Timing

```
Time         Action
------       ------
10:00:00     Candle #1 starts
10:00:59     Candle #1 closes
10:01:00     Candle #2 starts → AI ANALYZES candle #1 ⚡
10:01:59     Candle #2 closes
10:02:00     Candle #3 starts → AI ANALYZES candle #2 ⚡
```

### Trigger Priority (Fast Mode)

1. **⚡ 1-Min Candle Close** (PRIMARY)
   - Triggers every minute when candle closes
   - Ensures we analyze complete candlestick patterns
   - **Fastest** and most reliable trigger

2. **🚨 Urgent Price Change** (2%+)
   - Bypasses minimum time between analyses
   - Responds to sudden market moves
   - Higher priority than regular timing

3. **⏰ Maximum Time** (5 minutes)
   - Forces analysis if no other triggers activated
   - Prevents system from going silent
   - Ensures regular market checks

4. **📈 Significant Change** (0.8%+)
   - More sensitive than 15-min mode
   - Catches smaller price movements
   - Good for scalping opportunities

5. **🎯 Trigger Prices**
   - From previous AI signals
   - Executes when price reaches target

## Fast Trading Behavior

### Expected Signal Frequency

In 1-minute mode, expect signals:
- **Minimum**: Every 1-5 minutes
- **Active Market**: Every 1-2 minutes
- **Volatile Market**: Could be every minute!

### Example Day

```
10:00 - Market opens
10:01 - 🕐 Candle close → AI analyzes → HOLD
10:02 - 🕐 Candle close → AI analyzes → BUY 0.01 ETH
10:03 - 🕐 Candle close → AI analyzes → HOLD
10:04 - 📈 0.9% price jump → AI analyzes → HOLD
10:05 - 🕐 Candle close → AI analyzes → HOLD
10:06 - 🚨 2.1% price drop → AI analyzes → SELL
...
```

## Money Management (Still Protected!)

Even in fast mode, money management rules apply:
- **Max Risk**: 3% per trade
- **Conservative**: 2% default
- **Max Position**: 25% of portfolio
- **Min Trade**: $10

**The bot won't gamble just because it's faster!** 💰

## Performance Considerations

### Pros ✅
- Catch quick price movements
- More trading opportunities
- Faster reaction to market changes
- Better for volatile markets
- Scalping-friendly

### Cons ⚠️
- More OpenAI API calls (costs)
- More signals to process
- Can overtrade if not careful
- Needs active monitoring
- More noise in choppy markets

## Best Practices for 1-Min Trading

### 1. Monitor Costs
```bash
# Track OpenAI usage
# 1-min mode = ~60 analyses per hour (worst case)
# With smart triggers = ~10-20 per hour (typical)
```

### 2. Watch Consecutive Holds
- System automatically reduces frequency after 3+ holds
- Prevents wasting API calls in sideways markets

### 3. Adjust Risk for Faster Trading
```javascript
// For scalping, you might want smaller positions:
PUT /api/ai-trading/config
{
  "maxRiskPerTrade": 0.02,      // 2% instead of 3%
  "conservativeRisk": 0.01,     // 1% instead of 2%
  "maxPositionSize": 0.15       // 15% instead of 25%
}
```

### 4. Set Reasonable Expectations
- 1-min trading is **scalping**
- Expect many small wins/losses
- Profit comes from volume + consistency
- Not every minute will have a signal

## Monitoring Your Fast Bot

### Dashboard
```
http://localhost:3000/ai-trading.html
```

You'll see:
- ⚡ 1-Min Candle Tracking section
- **Orange border** (fast mode indicator)
- Updated trigger priorities
- Real-time candle close times

### Console Logs
```
🤖 Auto-trading subscribed to 1min kline: ethusdt
✅ Auto-trading started (Event-Driven Mode)
📊 Primary Triggers (Priority Order):
   1. 🕐 1-min candle close (PRIMARY - FAST TRADING)
   2. 🚨 Urgent price change: ±2.0% (bypasses min time)
   3. ⏰ Max time without analysis: 5 minutes
   4. 📈 Significant price change: ±0.8%
   5. 🎯 Price reaches trigger level from previous signal
```

### Debug Check
```bash
# Run debug to verify 1-min subscription
GET http://localhost:3000/api/ai-trading/debug

# Should show:
✅ 1-minute kline subscription active
Trading Timeframe: 1min
```

## Switching Back to 15-Min (If Needed)

If 1-minute is too fast or costly, you can switch back:

1. Edit `aiTrading.js`:
   ```javascript
   this.primaryTimeframe = '15min';
   this.minTimeBetweenAnalysis = 2 * 60 * 1000; // 2 min
   this.maxTimeBetweenAnalysis = 30 * 60 * 1000; // 30 min
   ```

2. Edit `index.js`:
   ```javascript
   sub: `market.${tradingSymbol}.kline.15min`
   ```

3. Restart server

## Cost Estimation

### OpenAI API Calls
```
Scenario                    Calls/Hour    Daily Cost (GPT-4o-mini)
-----------------------------------------------------------------
Conservative (3 holds)      ~10           ~$0.05
Normal Market              ~20           ~$0.10
Volatile Market            ~40           ~$0.20
Maximum (every minute)     ~60           ~$0.30
```

**Note**: These are estimates. Actual costs depend on:
- Market volatility
- Consecutive hold optimization
- API pricing (subject to change)

## Quick Start

1. **Restart Server**:
   ```bash
   node index.js
   ```

2. **Verify 1-Min Mode**:
   - Open dashboard
   - Click "🔍 Debug Check"
   - Look for "1-minute kline subscription active"

3. **Start Trading**:
   - Click "▶️ Start Auto-Trading"
   - Watch console for candle close triggers
   - Monitor signal creation

4. **First Signal**:
   - Should appear within 1-5 minutes
   - Check "Pending Signals" section
   - Review AI reasoning

## Timeframe Comparison

| Metric | 15-Min Mode | 1-Min Mode |
|--------|-------------|------------|
| **Speed** | Slow & Steady | Fast & Active |
| **Signals/Hour** | 2-4 | 10-40 |
| **Best For** | Swing trading | Scalping |
| **Risk** | Lower (more time) | Higher (faster) |
| **Costs** | Lower | Higher |
| **Opportunities** | Fewer, bigger | Many, smaller |

## Summary

🎯 **You're now in 1-minute fast trading mode!**

- ⚡ Analyzes every minute at candle close
- 📊 More sensitive to price changes (0.8% vs 1.5%)
- 🚀 Faster response times (1 min vs 2 min)
- 💰 Money management still protects you
- 🔥 Perfect for scalping volatile markets

**Happy fast trading!** 🚀📈

---

## Need Help?

- **Too many signals?** Increase `minTimeBetweenAnalysis`
- **Too few signals?** Decrease `priceChangeThreshold`
- **High API costs?** Switch to 5-min or 15-min timeframe
- **Missing signals?** Check debug dashboard

Remember: Fast trading requires active monitoring! 👀

