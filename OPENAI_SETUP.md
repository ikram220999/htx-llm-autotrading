# OpenAI Integration Setup Guide

This guide explains how to configure and use the OpenAI integration for AI-powered trading analysis.

## 🔑 Configuration

### 1. Get Your OpenAI API Key

1. Go to [OpenAI Platform](https://platform.openai.com/)
2. Sign up or log in to your account
3. Navigate to API Keys section
4. Create a new API key
5. Copy your API key (it starts with `sk-`)

### 2. Set Up Environment Variables

Create a `.env` file in the root directory of your project:

```bash
OPENAI_API_KEY=sk-your-actual-api-key-here
PORT=3000
```

**Important:** Never commit your `.env` file to version control!

### 3. Install Dependencies

```bash
npm install
```

This will install the `dotenv` package needed for environment variable management.

### 4. Start the Server

```bash
npm start
```

You should see:
```
✅ OpenAI service initialized
HTX Market Data WebSocket server running on port 3000
```

## 📡 API Endpoints

### Check Configuration Status

```http
GET /api/ai/status
```

**Response:**
```json
{
  "success": true,
  "configured": true,
  "model": "gpt-4o-mini"
}
```

### Analyze Market Data

```http
POST /api/ai/analyze-market
Content-Type: application/json

{
  "marketData": {
    "symbol": "BTCUSDT",
    "price": 67000,
    "volume": 1234,
    "high": 68000,
    "low": 66000
  },
  "question": "What is the current trend?"
}
```

### Get Trading Advice

```http
POST /api/ai/trading-advice
Content-Type: application/json

{
  "portfolio": {
    "balance": 10000,
    "holdings": [
      { "symbol": "ETH", "amount": 2.5, "avgPrice": 3200 }
    ]
  },
  "marketConditions": {
    "ethPrice": 3400,
    "btcPrice": 67000,
    "trend": "bullish"
  }
}
```

### Summarize Transaction History

```http
POST /api/ai/summarize-transactions
Content-Type: application/json

{
  "transactions": [
    { "type": "buy", "symbol": "ETH", "amount": 2.5, "price": 3200 },
    { "type": "sell", "symbol": "BTC", "amount": 0.1, "price": 65000 }
  ]
}
```

### Analyze Candlestick Patterns

```http
POST /api/ai/analyze-candlesticks
Content-Type: application/json

{
  "candlestickData": [
    { "x": "2024-01-01", "y": [100, 110, 95, 105] }
  ],
  "symbol": "BTCUSDT",
  "period": "1day"
}
```

### Ask General Question

```http
POST /api/ai/ask
Content-Type: application/json

{
  "question": "What is the best strategy for DCA?",
  "context": {
    "userLevel": "beginner"
  }
}
```

### General Chat

```http
POST /api/ai/chat
Content-Type: application/json

{
  "messages": [
    { "role": "user", "content": "Explain Bitcoin halving" }
  ],
  "options": {
    "temperature": 0.7,
    "maxTokens": 500
  }
}
```

## 🛠️ Configuration Options

You can customize the OpenAI service in `openai.js`:

```javascript
// Default configuration
{
  apiKey: process.env.OPENAI_API_KEY,
  defaultModel: 'gpt-4o-mini',      // Cost-effective model
  maxTokens: 1000,                   // Max response length
  temperature: 0.7                   // Creativity (0-1)
}
```

### Available Models

- `gpt-4o-mini` - Fast and cost-effective (recommended)
- `gpt-4o` - More capable but more expensive
- `gpt-3.5-turbo` - Faster but less capable

## 💰 Cost Considerations

**GPT-4o-mini pricing (as of 2024):**
- Input: $0.15 per 1M tokens
- Output: $0.60 per 1M tokens

**Typical costs:**
- Market analysis: ~$0.001 - $0.003 per request
- Trading advice: ~$0.002 - $0.005 per request
- Transaction summary: ~$0.002 - $0.004 per request

**Tips to reduce costs:**
1. Use `gpt-4o-mini` instead of `gpt-4o`
2. Reduce `maxTokens` for shorter responses
3. Cache responses when appropriate
4. Summarize large datasets before sending

## 🔒 Security Best Practices

1. **Never expose your API key:**
   - Keep it in `.env` file
   - Add `.env` to `.gitignore`
   - Don't commit or share your key

2. **Use environment variables:**
   ```javascript
   const apiKey = process.env.OPENAI_API_KEY;
   ```

3. **Implement rate limiting:**
   - Limit requests per user/IP
   - Add cooldown periods
   - Monitor API usage

4. **Validate input:**
   - Check data before sending to API
   - Limit data size
   - Sanitize user input

## 🧪 Testing

Test if OpenAI is configured:

```bash
curl http://localhost:3000/api/ai/status
```

Test a simple question:

```bash
curl -X POST http://localhost:3000/api/ai/ask \
  -H "Content-Type: application/json" \
  -d '{"question": "What is Bitcoin?"}'
```

## 📊 Response Format

All AI endpoints return:

```json
{
  "success": true,
  "message": "AI response text here",
  "usage": {
    "prompt_tokens": 50,
    "completion_tokens": 100,
    "total_tokens": 150
  },
  "model": "gpt-4o-mini"
}
```

Error response:

```json
{
  "success": false,
  "error": "Error message",
  "statusCode": 400
}
```

## 🐛 Troubleshooting

### "OpenAI API key not configured"
- Check that `.env` file exists
- Verify `OPENAI_API_KEY` is set correctly
- Restart the server after adding the key

### "Invalid API key"
- Verify your API key is correct
- Check that it starts with `sk-`
- Ensure the key has not been revoked

### "Rate limit exceeded"
- You've exceeded your API quota
- Check your OpenAI account billing
- Add rate limiting to your endpoints

### "Request failed"
- Check your internet connection
- Verify OpenAI API is accessible
- Check firewall settings

## 📚 Additional Resources

- [OpenAI API Documentation](https://platform.openai.com/docs)
- [OpenAI Pricing](https://openai.com/pricing)
- [Best Practices Guide](https://platform.openai.com/docs/guides/production-best-practices)

## 🎯 Next Steps

1. Get your OpenAI API key
2. Create `.env` file with your key
3. Install dependencies (`npm install`)
4. Start the server (`npm start`)
5. Test the `/api/ai/status` endpoint
6. Integrate AI features into your frontend

---

**Note:** This integration uses GPT-4o-mini by default for cost-effectiveness. You can upgrade to more powerful models by modifying the configuration in `openai.js`.

