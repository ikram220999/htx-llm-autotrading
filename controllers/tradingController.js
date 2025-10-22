const db = require('../database');

class TradingController {
  // ==================== ACCOUNT OPERATIONS ====================
  
  // Get account info
  static getAccount(req, res) {
    try {
      const accountId = req.params.id || 1;
      const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
      
      if (!account) {
        return res.status(404).json({ error: 'Account not found' });
      }
      
      res.json({
        success: true,
        data: account
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // Update account balance
  static updateAccountBalance(req, res) {
    try {
      const accountId = req.params.id || 1;
      const { amount, operation } = req.body; // operation: 'add' or 'set'
      
      const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
      if (!account) {
        return res.status(404).json({ error: 'Account not found' });
      }

      let newBalance;
      if (operation === 'add') {
        newBalance = account.current_balance + parseFloat(amount);
      } else {
        newBalance = parseFloat(amount);
      }

      db.prepare(`
        UPDATE accounts 
        SET current_balance = ?, updated_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `).run(newBalance, accountId);

      res.json({
        success: true,
        message: 'Balance updated successfully',
        data: { current_balance: newBalance }
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // ==================== TRADE OPERATIONS ====================
  
  // Create a new trade (buy/sell)
  static createTrade(req, res) {
    try {
      const { symbol, type, amount, price, fee = 0, notes = '' } = req.body;
      const accountId = req.body.account_id || 1;

      // Validation
      if (!symbol || !type || !amount || !price) {
        return res.status(400).json({ 
          error: 'Missing required fields: symbol, type, amount, price' 
        });
      }

      if (!['buy', 'sell'].includes(type)) {
        return res.status(400).json({ error: 'Type must be "buy" or "sell"' });
      }

      const total = parseFloat(amount) * parseFloat(price);
      const totalWithFee = total + parseFloat(fee);

      // Get current account balance
      const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
      
      // Check balance for buy orders
      if (type === 'buy' && account.current_balance < totalWithFee) {
        return res.status(400).json({ 
          error: 'Insufficient balance',
          required: totalWithFee,
          available: account.current_balance
        });
      }

      // Start transaction
      const insertTrade = db.transaction(() => {
        // Insert trade
        const result = db.prepare(`
          INSERT INTO trades (account_id, symbol, type, amount, price, total, fee, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(accountId, symbol.toUpperCase(), type, amount, price, total, fee, notes);

        // Update account balance
        const balanceChange = type === 'buy' ? -totalWithFee : total - parseFloat(fee);
        db.prepare(`
          UPDATE accounts 
          SET current_balance = current_balance + ?, updated_at = CURRENT_TIMESTAMP 
          WHERE id = ?
        `).run(balanceChange, accountId);

        // Update portfolio
        this.updatePortfolio(accountId, symbol.toUpperCase(), type, amount, price);

        return result;
      });

      const result = insertTrade();

      res.json({
        success: true,
        message: 'Trade created successfully',
        data: {
          trade_id: result.lastInsertRowid,
          symbol: symbol.toUpperCase(),
          type,
          amount,
          price,
          total,
          fee
        }
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // Get all trades
  static getAllTrades(req, res) {
    try {
      const accountId = req.query.account_id || 1;
      const symbol = req.query.symbol;
      const type = req.query.type;
      const limit = parseInt(req.query.limit) || 100;
      const offset = parseInt(req.query.offset) || 0;

      let query = 'SELECT * FROM trades WHERE account_id = ?';
      const params = [accountId];

      if (symbol) {
        query += ' AND symbol = ?';
        params.push(symbol.toUpperCase());
      }

      if (type) {
        query += ' AND type = ?';
        params.push(type);
      }

      query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
      params.push(limit, offset);

      const trades = db.prepare(query).all(...params);

      res.json({
        success: true,
        count: trades.length,
        data: trades
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // Get single trade
  static getTrade(req, res) {
    try {
      const tradeId = req.params.id;
      const trade = db.prepare('SELECT * FROM trades WHERE id = ?').get(tradeId);

      if (!trade) {
        return res.status(404).json({ error: 'Trade not found' });
      }

      res.json({
        success: true,
        data: trade
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // Delete trade
  static deleteTrade(req, res) {
    try {
      const tradeId = req.params.id;
      const trade = db.prepare('SELECT * FROM trades WHERE id = ?').get(tradeId);

      if (!trade) {
        return res.status(404).json({ error: 'Trade not found' });
      }

      // Reverse the balance change
      const balanceChange = trade.type === 'buy' ? trade.total + trade.fee : -(trade.total - trade.fee);
      
      const deleteTx = db.transaction(() => {
        db.prepare('DELETE FROM trades WHERE id = ?').run(tradeId);
        db.prepare(`
          UPDATE accounts 
          SET current_balance = current_balance + ?, updated_at = CURRENT_TIMESTAMP 
          WHERE id = ?
        `).run(balanceChange, trade.account_id);
      });

      deleteTx();

      res.json({
        success: true,
        message: 'Trade deleted successfully'
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // ==================== PORTFOLIO OPERATIONS ====================
  
  // Update portfolio helper
  static updatePortfolio(accountId, symbol, type, amount, price) {
    const existing = db.prepare(
      'SELECT * FROM portfolio WHERE account_id = ? AND symbol = ?'
    ).get(accountId, symbol);

    if (existing) {
      // Update existing position
      let newAmount, newAvgPrice;
      
      if (type === 'buy') {
        newAmount = existing.total_amount + parseFloat(amount);
        newAvgPrice = ((existing.total_amount * existing.average_price) + (parseFloat(amount) * parseFloat(price))) / newAmount;
      } else {
        newAmount = existing.total_amount - parseFloat(amount);
        newAvgPrice = existing.average_price; // Keep same avg price on sell
      }

      if (newAmount <= 0) {
        // Remove from portfolio if sold all
        db.prepare('DELETE FROM portfolio WHERE id = ?').run(existing.id);
      } else {
        db.prepare(`
          UPDATE portfolio 
          SET total_amount = ?, average_price = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(newAmount, newAvgPrice, existing.id);
      }
    } else if (type === 'buy') {
      // Create new position
      db.prepare(`
        INSERT INTO portfolio (account_id, symbol, total_amount, average_price)
        VALUES (?, ?, ?, ?)
      `).run(accountId, symbol, amount, price);
    }
  }

  // Get portfolio
  static getPortfolio(req, res) {
    try {
      const accountId = req.query.account_id || 1;
      const portfolio = db.prepare(
        'SELECT * FROM portfolio WHERE account_id = ? ORDER BY symbol'
      ).all(accountId);

      res.json({
        success: true,
        count: portfolio.length,
        data: portfolio
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // Update portfolio current values
  static updatePortfolioValues(req, res) {
    try {
      const { prices } = req.body; // { "BTC": 67000, "ETH": 3200 }
      
      if (!prices || typeof prices !== 'object') {
        return res.status(400).json({ error: 'Prices object required' });
      }

      const updated = [];
      
      for (const [symbol, currentPrice] of Object.entries(prices)) {
        const positions = db.prepare(
          'SELECT * FROM portfolio WHERE symbol = ?'
        ).all(symbol.toUpperCase());

        positions.forEach(position => {
          const currentValue = position.total_amount * parseFloat(currentPrice);
          const profitLoss = currentValue - (position.total_amount * position.average_price);

          db.prepare(`
            UPDATE portfolio 
            SET current_value = ?, profit_loss = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `).run(currentValue, profitLoss, position.id);

          updated.push({
            symbol: position.symbol,
            current_value: currentValue,
            profit_loss: profitLoss
          });
        });
      }

      res.json({
        success: true,
        message: 'Portfolio values updated',
        data: updated
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // ==================== ORDERS OPERATIONS ====================
  
  // Create order
  static createOrder(req, res) {
    try {
      const { symbol, type, order_type = 'market', amount, price, trigger_price } = req.body;
      const accountId = req.body.account_id || 1;

      if (!symbol || !type || !amount) {
        return res.status(400).json({ error: 'Missing required fields' });
      }

      const result = db.prepare(`
        INSERT INTO orders (account_id, symbol, type, order_type, amount, price, trigger_price)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(accountId, symbol.toUpperCase(), type, order_type, amount, price, trigger_price);

      res.json({
        success: true,
        message: 'Order created successfully',
        data: { order_id: result.lastInsertRowid }
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // Get all orders
  static getAllOrders(req, res) {
    try {
      const accountId = req.query.account_id || 1;
      const status = req.query.status;

      let query = 'SELECT * FROM orders WHERE account_id = ?';
      const params = [accountId];

      if (status) {
        query += ' AND status = ?';
        params.push(status);
      }

      query += ' ORDER BY created_at DESC';

      const orders = db.prepare(query).all(...params);

      res.json({
        success: true,
        count: orders.length,
        data: orders
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // Cancel order
  static cancelOrder(req, res) {
    try {
      const orderId = req.params.id;
      
      db.prepare(`
        UPDATE orders 
        SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `).run(orderId);

      res.json({
        success: true,
        message: 'Order cancelled successfully'
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // ==================== ANALYTICS ====================
  
  // Get trade summary
  static getTradeSummary(req, res) {
    try {
      const summary = db.prepare('SELECT * FROM trade_summary').all();
      
      res.json({
        success: true,
        data: summary
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // Get profit/loss report
  static getProfitLoss(req, res) {
    try {
      const accountId = req.query.account_id || 1;
      
      // Get account
      const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
      
      // Get portfolio total value
      const portfolioValue = db.prepare(`
        SELECT COALESCE(SUM(current_value), 0) as total_value,
               COALESCE(SUM(profit_loss), 0) as total_profit_loss
        FROM portfolio WHERE account_id = ?
      `).get(accountId);

      // Total account value
      const totalValue = account.current_balance + portfolioValue.total_value;
      const totalProfitLoss = totalValue - account.initial_balance;
      const profitLossPercent = (totalProfitLoss / account.initial_balance) * 100;

      res.json({
        success: true,
        data: {
          initial_balance: account.initial_balance,
          current_balance: account.current_balance,
          portfolio_value: portfolioValue.total_value,
          total_value: totalValue,
          profit_loss: totalProfitLoss,
          profit_loss_percent: profitLossPercent,
          portfolio_profit_loss: portfolioValue.total_profit_loss
        }
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // Get trade statistics
  static getStatistics(req, res) {
    try {
      const accountId = req.query.account_id || 1;

      const stats = db.prepare(`
        SELECT 
          COUNT(*) as total_trades,
          SUM(CASE WHEN type = 'buy' THEN 1 ELSE 0 END) as total_buys,
          SUM(CASE WHEN type = 'sell' THEN 1 ELSE 0 END) as total_sells,
          SUM(CASE WHEN type = 'buy' THEN total ELSE 0 END) as total_bought_value,
          SUM(CASE WHEN type = 'sell' THEN total ELSE 0 END) as total_sold_value,
          SUM(fee) as total_fees,
          COUNT(DISTINCT symbol) as unique_symbols,
          MIN(created_at) as first_trade_date,
          MAX(created_at) as last_trade_date
        FROM trades
        WHERE account_id = ? AND status = 'completed'
      `).get(accountId);

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  // Clear all data (for testing)
  static clearAllData(req, res) {
    try {
      db.prepare('DELETE FROM trades').run();
      db.prepare('DELETE FROM orders').run();
      db.prepare('DELETE FROM portfolio').run();
      db.prepare('UPDATE accounts SET current_balance = initial_balance, updated_at = CURRENT_TIMESTAMP').run();

      res.json({
        success: true,
        message: 'All trading data cleared successfully'
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
}

module.exports = TradingController;

