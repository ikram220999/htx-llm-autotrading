# Trading API Documentation

## Base URL
```
http://localhost:3000/api/trading
```

## Account Endpoints

### Get Account Info
```http
GET /api/trading/account/:id?
```
**Parameters:**
- `id` (optional): Account ID (default: 1)

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "name": "Main Account",
    "initial_balance": 10000.00,
    "current_balance": 8500.00,
    "created_at": "2024-01-01 00:00:00",
    "updated_at": "2024-01-02 10:30:00"
  }
}
```

### Update Account Balance
```http
PUT /api/trading/account/:id/balance
```
**Body:**
```json
{
  "amount": 1000.00,
  "operation": "add"  // "add" or "set"
}
```

---

## Trade Endpoints

### Create Trade (Buy/Sell)
```http
POST /api/trading/trades
```
**Body:**
```json
{
  "symbol": "BTC",
  "type": "buy",     // "buy" or "sell"
  "amount": 0.5,
  "price": 67000.00,
  "fee": 10.00,      // optional
  "notes": "..."     // optional
}
```

**Response:**
```json
{
  "success": true,
  "message": "Trade created successfully",
  "data": {
    "trade_id": 1,
    "symbol": "BTC",
    "type": "buy",
    "amount": 0.5,
    "price": 67000.00,
    "total": 33500.00,
    "fee": 10.00
  }
}
```

**Errors:**
- `400`: Insufficient balance
- `400`: Missing required fields
- `400`: Invalid type

### Get All Trades
```http
GET /api/trading/trades?account_id=1&symbol=BTC&type=buy&limit=50&offset=0
```
**Query Parameters:**
- `account_id` (optional): Filter by account
- `symbol` (optional): Filter by symbol
- `type` (optional): Filter by type (buy/sell)
- `limit` (optional): Number of results (default: 100)
- `offset` (optional): Pagination offset (default: 0)

**Response:**
```json
{
  "success": true,
  "count": 10,
  "data": [
    {
      "id": 1,
      "account_id": 1,
      "symbol": "BTC",
      "type": "buy",
      "amount": 0.5,
      "price": 67000.00,
      "total": 33500.00,
      "fee": 10.00,
      "status": "completed",
      "notes": "",
      "created_at": "2024-01-01 10:00:00"
    }
  ]
}
```

### Get Single Trade
```http
GET /api/trading/trades/:id
```

### Delete Trade
```http
DELETE /api/trading/trades/:id
```
Note: This will reverse the balance change.

---

## Portfolio Endpoints

### Get Portfolio
```http
GET /api/trading/portfolio?account_id=1
```

**Response:**
```json
{
  "success": true,
  "count": 3,
  "data": [
    {
      "id": 1,
      "account_id": 1,
      "symbol": "BTC",
      "total_amount": 1.5,
      "average_price": 66000.00,
      "current_value": 100500.00,
      "profit_loss": 1500.00,
      "updated_at": "2024-01-02 10:00:00"
    }
  ]
}
```

### Update Portfolio Values
```http
PUT /api/trading/portfolio/update-values
```
**Body:**
```json
{
  "prices": {
    "BTC": 67000.00,
    "ETH": 3200.00,
    "USDT": 1.00
  }
}
```
This updates current_value and profit_loss for all positions.

---

## Order Endpoints

### Create Order
```http
POST /api/trading/orders
```
**Body:**
```json
{
  "symbol": "BTC",
  "type": "buy",
  "order_type": "limit",  // "market", "limit", "stop"
  "amount": 0.5,
  "price": 65000.00,      // for limit orders
  "trigger_price": 66000.00  // for stop orders
}
```

### Get All Orders
```http
GET /api/trading/orders?account_id=1&status=pending
```
**Query Parameters:**
- `account_id` (optional)
- `status` (optional): pending, filled, cancelled, partial

### Cancel Order
```http
DELETE /api/trading/orders/:id
```

---

## Analytics Endpoints

### Get Trade Summary
```http
GET /api/trading/summary
```
Returns aggregated statistics per symbol.

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "symbol": "BTC",
      "trade_count": 10,
      "total_bought": 2.5,
      "total_sold": 1.0,
      "net_spent": 100000.00,
      "avg_price": 66666.67,
      "first_trade": "2024-01-01 00:00:00",
      "last_trade": "2024-01-10 00:00:00"
    }
  ]
}
```

### Get Profit/Loss Report
```http
GET /api/trading/profit-loss?account_id=1
```

**Response:**
```json
{
  "success": true,
  "data": {
    "initial_balance": 10000.00,
    "current_balance": 5000.00,
    "portfolio_value": 7500.00,
    "total_value": 12500.00,
    "profit_loss": 2500.00,
    "profit_loss_percent": 25.00,
    "portfolio_profit_loss": 1500.00
  }
}
```

### Get Statistics
```http
GET /api/trading/statistics?account_id=1
```

**Response:**
```json
{
  "success": true,
  "data": {
    "total_trades": 50,
    "total_buys": 30,
    "total_sells": 20,
    "total_bought_value": 150000.00,
    "total_sold_value": 80000.00,
    "total_fees": 500.00,
    "unique_symbols": 5,
    "first_trade_date": "2024-01-01 00:00:00",
    "last_trade_date": "2024-01-10 00:00:00"
  }
}
```

---

## Utility Endpoints

### Clear All Data
```http
DELETE /api/trading/clear-all
```
⚠️ **Warning**: This deletes all trades, orders, and resets balances. Use for testing only.

---

## Example Usage (JavaScript)

### Create a Buy Trade
```javascript
const response = await fetch('http://localhost:3000/api/trading/trades', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    symbol: 'BTC',
    type: 'buy',
    amount: 0.1,
    price: 67000.00,
    fee: 5.00
  })
});

const data = await response.json();
console.log(data);
```

### Get Portfolio
```javascript
const response = await fetch('http://localhost:3000/api/trading/portfolio');
const data = await response.json();
console.log(data.data);
```

### Get Profit/Loss
```javascript
const response = await fetch('http://localhost:3000/api/trading/profit-loss');
const data = await response.json();
console.log(`Total P/L: $${data.data.profit_loss}`);
console.log(`Return: ${data.data.profit_loss_percent}%`);
```

---

## Database Schema

### Tables

#### `accounts`
- id (PK)
- name
- initial_balance
- current_balance
- created_at
- updated_at

#### `trades`
- id (PK)
- account_id (FK)
- symbol
- type (buy/sell)
- amount
- price
- total
- fee
- status (pending/completed/cancelled)
- notes
- created_at

#### `portfolio`
- id (PK)
- account_id (FK)
- symbol
- total_amount
- average_price
- current_value
- profit_loss
- updated_at

#### `orders`
- id (PK)
- account_id (FK)
- symbol
- type (buy/sell)
- order_type (market/limit/stop)
- amount
- price
- trigger_price
- status (pending/filled/cancelled/partial)
- filled_amount
- created_at
- updated_at

---

## Error Handling

All endpoints return errors in the following format:
```json
{
  "error": "Error message description"
}
```

Common HTTP status codes:
- `200`: Success
- `400`: Bad request (validation error)
- `404`: Resource not found
- `500`: Internal server error

