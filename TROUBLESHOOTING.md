# 🔧 Auto-Trading Troubleshooting Guide

## ❌ "Auto-trading not creating any signals"

### Quick Diagnostic

**Run the debug check:**
1. Open `http://localhost:3000/ai-trading.html`
2. Click "🔍 Debug Check" button
3. Check what's red/yellow

## 📋 Common Issues & Solutions

### Issue 1: Auto-Trading Not Started

**Symptom:**
- No signals being created
- Status shows "STOPPED"

**Solution:**
```
1. Open http://localhost:3000/ai-trading.html
2. Click "▶️ Start Auto-Trading"
3. Confirm when prompted
```

---

### Issue 2: OpenAI API Key Not Configured

**Symptom:**
- "OpenAI API key not configured" error
- Signals not created
- Debug shows OpenAI: NOT SET

**Solution:**
```bash
# 1. Create .env file in project root
OPENAI_API_KEY=sk-your-actual-key-here
PORT=3000

# 2. Restart server
npm start

# 3. Check if configured
curl http://localhost:3000/api/ai/status
```

**Get API Key:**
1. Visit https://platform.openai.com/
2. Sign up / Log in
3. Go to API Keys
4. Create new key
5. Copy and paste into .env

---

### Issue 3: WebSocket Not Connected

**Symptom:**
- No price updates received
- Debug shows WebSocket: DISCONNECTED
- Console shows connection errors

**Solution:**
```bash
# Just restart the server
npm start
```

If still not working:
- Check internet connection
- Check if HTX API is accessible
- Try again in 1 minute

---

### Issue 4: No WebSocket Subscriptions

**Symptom:**
- WebSocket connected but no data
- Debug shows "0 subscriptions"
- No price updates

**Solution:**
```
1. Open http://localhost:3000 (main chart page)
2. Wait for chart to load
3. This establishes WebSocket subscriptions
4. Then go back to ai-trading.html
```

**Why?** The WebSocket subscriptions are created when you open the main chart page.

---

### Issue 5: Not Receiving Price Updates

**Symptom:**
- Auto-trading running
- WebSocket connected
- But "Last Price: None"

**Solutions:**

**A. Wait longer:**
```
Price updates come every few seconds
Wait 30-60 seconds
Refresh the page
```

**B. Check subscriptions:**
```bash
curl http://localhost:3000/api/ai-trading/debug

# Look for activeSubscriptions
# Should see: market.ethusdt.detail
```

**C. Open main page:**
```
1. Open http://localhost:3000
2. Load the chart
3. Then go to ai-trading.html
```

---

### Issue 6: Signals Created But AI Not Analyzing

**Symptom:**
- Price updates coming
- Auto-trading running
- But no triggers firing

**Check Why:**
```bash
# Check console logs on server
# Look for:
⏸️  Waiting... <reason>
```

**Common reasons:**

**A. Waiting for 15-min candle close:**
```
Solution: Wait up to 15 minutes for next candle
Or: Price needs to change 3%+ for urgent trigger
```

**B. Too soon since last analysis:**
```
Minimum 2 minutes between analyses
Wait for the minimum interval
```

**C. Multiple holds (market not moving):**
```
After 3+ hold signals, system waits longer
This is normal - market is sideways
```

---

### Issue 7: AI Analysis Fails

**Symptom:**
- Trigger fires
- But analysis errors out
- Console shows errors

**Check:**

**A. OpenAI API errors:**
```bash
# Common errors:
- "Invalid API key" → Check .env file
- "Rate limit exceeded" → Wait 1 minute
- "Insufficient quota" → Add credits to OpenAI account
```

**B. Network errors:**
```bash
# Check:
- Internet connection
- Firewall not blocking OpenAI
- Server can reach api.openai.com
```

---

### Issue 8: Insufficient Balance Errors

**Symptom:**
- Signals created
- But trades not executing
- "Insufficient balance" errors

**Check:**
```bash
curl http://localhost:3000/api/ai-trading/balances

# See your current USDT and ETH
```

**Solutions:**

**A. Add USDT for buying:**
```
1. Go to http://localhost:3000/api/trading/account/1/balance
2. PUT request to update balance
OR
1. Open ai-trading.html
2. Check "Balances" section
3. Manually add funds to database
```

**B. Add ETH for selling:**
```
Need ETH in portfolio to sell
Add transactions to build portfolio
```

---

## 🔍 Debug Commands

### Check Everything:
```bash
curl http://localhost:3000/api/ai-trading/debug
```

### Check Auto-Trading Status:
```bash
curl http://localhost:3000/api/ai-trading/status
```

### Check OpenAI:
```bash
curl http://localhost:3000/api/ai/status
```

### Check Signals Created:
```bash
curl http://localhost:3000/api/ai-trading/signals
```

### Check Balances:
```bash
curl http://localhost:3000/api/ai-trading/balances
```

---

## 📊 Server Console Logs

### What to Look For:

**Healthy System:**
```
✅ OpenAI service initialized
✅ Auto-trading started (Event-Driven Mode)
📊 Primary Triggers (Priority Order):
   1. 🕐 15-min candle close (PRIMARY)
   ...
🏓 Ping/Pong heartbeat
📡 Received data from HTX: market.ethusdt.detail
⏸️  Waiting... <reason> | Price: $3455.50
```

**Problems:**
```
⚠️ OpenAI API key not configured
❌ Error: OpenAI API key not configured
❌ WebSocket disconnected
Error parsing WebSocket message
```

---

## ✅ Complete Checklist

Run through this checklist:

- [ ] Server is running (`npm start`)
- [ ] .env file exists with OPENAI_API_KEY
- [ ] Opened http://localhost:3000 to establish WebSocket
- [ ] Opened http://localhost:3000/ai-trading.html
- [ ] Clicked "▶️ Start Auto-Trading"
- [ ] Debug check shows all green ✅
- [ ] Wait 1-15 minutes for first trigger
- [ ] Check console logs for activity
- [ ] Check signals page for created signals

---

## 🚨 Emergency: Force a Test Signal

If everything looks good but still no signals, force a manual analysis:

```bash
# Get current data
curl http://localhost:3000/api/ticker/ethusdt
curl http://localhost:3000/api/kline/ethusdt?period=15min&size=50

# Force manual analysis
curl -X POST http://localhost:3000/api/ai-trading/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "candlestickData": <paste kline data>,
    "currentPrice": <paste current price>,
    "symbol": "ethusdt"
  }'
```

Or use the dashboard:
1. Go to "Manual Analysis" section
2. Click "🔍 Analyze Once"

---

## 📞 Still Not Working?

### Check These:

1. **Node.js version:** `node --version` (should be 14+)
2. **Dependencies installed:** `npm install`
3. **Port 3000 available:** Nothing else using port 3000
4. **Firewall:** Not blocking WebSocket connections
5. **Database:** trading.db file exists and writable

### Get More Info:

```bash
# Check server logs
node index.js

# Look for errors in:
- WebSocket connection
- OpenAI initialization
- Database operations
```

### Test Each Component:

**1. Test OpenAI:**
```bash
curl http://localhost:3000/test-openai.html
# Try asking a simple question
```

**2. Test WebSocket:**
```bash
curl http://localhost:3000/test-websocket.html
# Should see live price updates
```

**3. Test Database:**
```bash
curl http://localhost:3000/api/trading/account/1
# Should return account data
```

---

## 💡 Common Scenarios

### Scenario 1: "Just started, waiting forever"

**Expected:** First analysis happens when:
- Initial startup (immediate)
- Then waits for 15-min candle close
- OR 1.5%+ price change
- OR 3%+ urgent change

**Timeline:**
```
12:00 - Start auto-trading → Immediate analysis
12:00-12:15 - Waiting for candle close
12:15:05 - Candle closes → Analysis triggered
```

**Solution:** Be patient, can take up to 15 minutes.

---

### Scenario 2: "Analyzing but not trading"

**Reasons:**
1. **Low confidence (<70%):** Signals created but not auto-executed
2. **Hold signals:** AI says "hold" → No trade
3. **Insufficient balance:** Checked balances?

**Check:**
```bash
curl http://localhost:3000/api/ai-trading/signals?status=pending
# See pending signals and their confidence
```

---

### Scenario 3: "Too many hold signals"

**This is normal!** AI is being cautious.

Market might be:
- Sideways (no clear trend)
- Low volume
- Consolidating
- Uncertain

**What happens:**
- After 3+ holds, system waits longer between analyses
- Saves API costs
- Waits for clearer signals

**Not a problem:** Just means market isn't giving clear buy/sell signals.

---

## 📚 Summary

**Most common issue:** **Not started!** 
→ Just click "▶️ Start Auto-Trading"

**Second most common:** **OpenAI not configured**
→ Add API key to .env and restart

**Third most common:** **Waiting for trigger**
→ Be patient, can take 15 minutes

**Use the debug button!** It will tell you exactly what's wrong. 🔍

