const Database = require('better-sqlite3');
const path = require('path');

// Initialize database
const db = new Database(path.join(__dirname, 'trading.db'), { verbose: console.log });

// Enable foreign keys
db.pragma('foreign_keys = ON');

// Create tables
function initDatabase() {
  // Users/Accounts table
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      initial_balance REAL NOT NULL DEFAULT 10000.00,
      current_balance REAL NOT NULL DEFAULT 10000.00,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Trades table
  db.exec(`
    CREATE TABLE IF NOT EXISTS trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL DEFAULT 1,
      symbol TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('buy', 'sell')),
      amount REAL NOT NULL,
      price REAL NOT NULL,
      total REAL NOT NULL,
      fee REAL DEFAULT 0,
      status TEXT DEFAULT 'completed' CHECK(status IN ('pending', 'completed', 'cancelled')),
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (account_id) REFERENCES accounts(id)
    )
  `);

  // Portfolio/Holdings table
  db.exec(`
    CREATE TABLE IF NOT EXISTS portfolio (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL DEFAULT 1,
      symbol TEXT NOT NULL,
      total_amount REAL NOT NULL DEFAULT 0,
      average_price REAL NOT NULL DEFAULT 0,
      current_value REAL DEFAULT 0,
      profit_loss REAL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (account_id) REFERENCES accounts(id),
      UNIQUE(account_id, symbol)
    )
  `);

  // Orders table (for pending/limit orders)
  db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL DEFAULT 1,
      symbol TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('buy', 'sell')),
      order_type TEXT DEFAULT 'market' CHECK(order_type IN ('market', 'limit', 'stop')),
      amount REAL NOT NULL,
      price REAL,
      trigger_price REAL,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'filled', 'cancelled', 'partial')),
      filled_amount REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (account_id) REFERENCES accounts(id)
    )
  `);

  // AI Trading Signals table
  db.exec(`
    CREATE TABLE IF NOT EXISTS trading_signals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL DEFAULT 1,
      symbol TEXT NOT NULL,
      signal_type TEXT NOT NULL CHECK(signal_type IN ('buy', 'sell', 'hold')),
      confidence REAL DEFAULT 0,
      current_price REAL NOT NULL,
      trigger_price REAL,
      target_price REAL,
      stop_loss REAL,
      suggested_amount REAL,
      analysis TEXT,
      market_data TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'executed', 'cancelled', 'expired')),
      executed_trade_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      executed_at DATETIME,
      FOREIGN KEY (account_id) REFERENCES accounts(id),
      FOREIGN KEY (executed_trade_id) REFERENCES trades(id)
    )
  `);

  // Trade history view for analytics
  db.exec(`
    CREATE VIEW IF NOT EXISTS trade_summary AS
    SELECT 
      symbol,
      COUNT(*) as trade_count,
      SUM(CASE WHEN type = 'buy' THEN amount ELSE 0 END) as total_bought,
      SUM(CASE WHEN type = 'sell' THEN amount ELSE 0 END) as total_sold,
      SUM(CASE WHEN type = 'buy' THEN total ELSE -total END) as net_spent,
      AVG(price) as avg_price,
      MIN(created_at) as first_trade,
      MAX(created_at) as last_trade
    FROM trades
    WHERE status = 'completed'
    GROUP BY symbol
  `);

  // Create default account if none exists
  const accountCount = db.prepare('SELECT COUNT(*) as count FROM accounts').get();
  if (accountCount.count === 0) {
    db.prepare(`
      INSERT INTO accounts (name, initial_balance, current_balance)
      VALUES (?, ?, ?)
    `).run('Main Account', 10000.00, 10000.00);
    
    console.log('✅ Created default trading account with $10,000');
  }

  console.log('✅ Database initialized successfully');
}

// Initialize on load
initDatabase();

module.exports = db;

