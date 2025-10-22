# HTX Market Data - WebSocket Real-Time Price Tracker + Trading System

A comprehensive cryptocurrency trading platform with real-time price tracking, WebSocket updates, and a full-featured trading database system.

## Features

### Market Data & Charts
- **Real-Time WebSocket Updates**: Live price data streaming from HTX exchange
- **Interactive Candlestick Charts**: Beautiful ApexCharts visualization with live updates
- **Live Statistics**: Real-time 24h high, low, volume, and price changes
- **Multiple Trading Pairs**: Support for any HTX trading pair (BTC, ETH, etc.)
- **Auto-Reconnection**: Automatic reconnection if WebSocket connection drops

### Trading System (NEW! 🎉)
- **SQL Database**: SQLite-based persistent storage for all trading data
- **Trade Management**: Create, view, and delete buy/sell trades
- **Portfolio Tracking**: Automatic portfolio calculation with P/L tracking
- **Order Management**: Create limit/market/stop orders
- **Account Management**: Track balances and transaction history
- **Analytics**: Comprehensive statistics and profit/loss reports
- **REST API**: Full-featured trading API with 15+ endpoints

## Installation

1. Install dependencies:
```bash
npm install
```

2. Start the server:
```bash
npm start
```

3. Open your browser and navigate to:

**Main Dashboard (Charts + Trading)**
```
http://localhost:3000
```

**Trading API Test Console**
```
http://localhost:3000/trading-api-test.html
```

**WebSocket Debug Console**
```
http://localhost:3000/test-websocket.html
```

## How It Works

### Backend (WebSocket Server)

The server (`index.js`) acts as a WebSocket proxy between the client and HTX exchange:

1. **Connects to HTX WebSocket**: Establishes a persistent connection to `wss://api.huobi.pro/ws`
2. **Handles Compression**: Automatically decompresses gzip-compressed messages from HTX
3. **Manages Subscriptions**: Forwards subscription requests from clients to HTX
4. **Broadcasts Updates**: Relays real-time price updates to all connected clients
5. **Auto-Reconnection**: Automatically reconnects and resubscribes if connection drops

### Frontend (WebSocket Client)

The client (`index.html`) receives real-time updates:

1. **WebSocket Connection**: Connects to the local server at `ws://localhost:3000`
2. **Initial Data Load**: Fetches historical candlestick data via REST API
3. **Live Updates**: Subscribes to real-time ticker and kline (candlestick) updates
4. **Dynamic Charts**: Updates statistics and charts as new data arrives
5. **Toggle Control**: Enable/disable live updates with a checkbox

## Trading API

The application now includes a complete trading system with SQL database storage.

### Quick Start - Create Your First Trade

```bash
# Buy 0.1 BTC at $67,000
curl -X POST http://localhost:3000/api/trading/trades \
  -H "Content-Type: application/json" \
  -d '{
    "symbol": "BTC",
    "type": "buy",
    "amount": 0.1,
    "price": 67000
  }'
```

### Trading API Endpoints

**Account Management**
- `GET /api/trading/account/:id` - Get account info and balance
- `PUT /api/trading/account/:id/balance` - Update account balance

**Trades**
- `POST /api/trading/trades` - Create new buy/sell trade
- `GET /api/trading/trades` - Get all trades (with filters)
- `GET /api/trading/trades/:id` - Get single trade
- `DELETE /api/trading/trades/:id` - Delete trade

**Portfolio**
- `GET /api/trading/portfolio` - Get current holdings
- `PUT /api/trading/portfolio/update-values` - Update portfolio with current prices

**Orders**
- `POST /api/trading/orders` - Create limit/market/stop order
- `GET /api/trading/orders` - Get all orders
- `DELETE /api/trading/orders/:id` - Cancel order

**Analytics**
- `GET /api/trading/profit-loss` - Get P/L report
- `GET /api/trading/statistics` - Get trading statistics
- `GET /api/trading/summary` - Get trade summary by symbol

**See `API_DOCS.md` for complete API documentation and `TRADING_GUIDE.md` for usage examples.**

## WebSocket Subscriptions

The application subscribes to two types of HTX WebSocket channels:

### 1. Ticker Updates (Price Data)
```javascript
{
  "sub": "market.btcusdt.detail",
  "id": "btcusdt_detail"
}
```
Provides real-time price, volume, and 24h statistics.

### 2. Kline Updates (Candlestick Data)
```javascript
{
  "sub": "market.btcusdt.kline.1day",
  "id": "btcusdt_kline_1day"
}
```
Provides real-time candlestick updates for the selected time period.

## REST API Endpoints (For Initial Data)

The server still provides REST API endpoints for fetching historical data:

- `GET /api/symbols` - Get all trading symbols
- `GET /api/ticker/:symbol` - Get ticker for specific symbol
- `GET /api/tickers` - Get all tickers
- `GET /api/depth/:symbol` - Get order book depth
- `GET /api/trades/:symbol` - Get recent trades
- `GET /api/kline/:symbol` - Get candlestick/kline data
- `GET /api/market-status` - Get market status
- `GET /api/stats/:symbol` - Get 24hr statistics

## Configuration

### Change Port
Edit `index.js` and modify:
```javascript
const PORT = process.env.PORT || 3000;
```

### WebSocket URL (for different deployments)
Edit `index.html` and modify:
```javascript
const WS_URL = 'ws://localhost:3000';
```

## Trading Pairs

You can track any HTX trading pair by entering it in the "Trading Pair" field:

- `btcusdt` - Bitcoin / USDT
- `ethusdt` - Ethereum / USDT
- `bnbusdt` - Binance Coin / USDT
- `solusdt` - Solana / USDT
- And many more...

## Time Periods

Available candlestick time periods:
- 1min, 5min, 15min, 30min
- 60min (1 hour), 4hour
- 1day, 1week, 1mon

## Advantages of WebSocket vs REST API Polling

### WebSocket (Current Implementation)
✅ Real-time updates (instant)
✅ Lower server load
✅ Lower bandwidth usage
✅ More efficient for live data
✅ Bidirectional communication

### REST API Polling (Previous Implementation)
❌ Delayed updates (polling interval)
❌ Higher server load (repeated requests)
❌ Higher bandwidth usage
❌ Less efficient
❌ Unidirectional communication

## Technical Details

### HTX WebSocket API
- **URL**: `wss://api.huobi.pro/ws`
- **Compression**: GZIP (automatically handled)
- **Ping/Pong**: Server responds to ping messages to keep connection alive
- **Message Format**: JSON

### Libraries Used
- **Express**: Web server framework
- **ws**: WebSocket server and client
- **better-sqlite3**: Fast, synchronous SQLite3 database
- **zlib**: GZIP decompression (Node.js built-in)
- **ApexCharts**: Interactive charting library (frontend)

## Troubleshooting

### WebSocket not connecting
- Check if port 3000 is available
- Ensure the server is running
- Check browser console for errors

### No price updates
- Verify the trading pair is valid on HTX
- Check if "Live WebSocket Updates" is enabled
- Look for WebSocket errors in browser console

### Server crashes
- Check if all dependencies are installed (`npm install`)
- Verify Node.js version (recommended: v14+)

## License

ISC

