const https = require('https');

/**
 * OpenAI API Configuration and Communication Handler
 * Handles all interactions with OpenAI's API
 */

class OpenAIService {
  constructor() {
    // Configuration
    this.apiKey = process.env.OPENAI_API_KEY || '';
    this.apiBase = 'api.openai.com';
    this.apiVersion = 'v1';
    this.defaultModel = 'gpt-4o-mini'; // Cost-effective model
    this.temperature = 0.7;
    
    // Validate API key
    if (!this.apiKey) {
      console.warn('⚠️ OpenAI API key not configured. Set OPENAI_API_KEY environment variable.');
    } else {
      console.log('✅ OpenAI service initialized');
    }
  }

  /**
   * Make a request to OpenAI API
   * @param {string} endpoint - API endpoint (e.g., '/chat/completions')
   * @param {object} data - Request payload
   * @returns {Promise<object>} API response
   */
  async makeRequest(endpoint, data) {
    return new Promise((resolve, reject) => {
      const requestData = JSON.stringify(data);
      
      const options = {
        hostname: this.apiBase,
        path: `/${this.apiVersion}${endpoint}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Length': Buffer.byteLength(requestData)
        }
      };

      const req = https.request(options, (res) => {
        let responseData = '';

        res.on('data', (chunk) => {
          responseData += chunk;
        });

        res.on('end', () => {
          try {
            const parsed = JSON.parse(responseData);
            
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(parsed);
            } else {
              reject({
                statusCode: res.statusCode,
                error: parsed.error || parsed
              });
            }
          } catch (error) {
            reject({
              statusCode: res.statusCode,
              error: 'Failed to parse response',
              raw: responseData
            });
          }
        });
      });

      req.on('error', (error) => {
        reject({
          error: 'Request failed',
          details: error.message
        });
      });

      req.write(requestData);
      req.end();
    });
  }

  /**
   * Send a chat completion request
   * @param {string|array} messages - Message(s) to send
   * @param {object} options - Additional options
   * @returns {Promise<object>} Chat completion response
   */
  async chat(messages, options = {}) {
    if (!this.apiKey) {
      throw new Error('OpenAI API key not configured');
    }

    // Convert single message string to messages array
    if (typeof messages === 'string') {
      messages = [{ role: 'user', content: messages }];
    }

    const requestData = {
      model: options.model || this.defaultModel,
      messages: messages,
      max_tokens: options.maxTokens || this.maxTokens,
      temperature: options.temperature !== undefined ? options.temperature : this.temperature,
      ...options
    };

    try {
      const response = await this.makeRequest('/chat/completions', requestData);
      return {
        success: true,
        message: response.choices[0]?.message?.content || '',
        usage: response.usage,
        model: response.model,
        raw: response
      };
    } catch (error) {
      console.error('OpenAI chat error:', error);
      return {
        success: false,
        error: error.error || error.details || 'Unknown error',
        statusCode: error.statusCode
      };
    }
  }

  /**
   * Analyze trading data using AI
   * @param {object} marketData - Market data to analyze
   * @param {string} question - Optional specific question
   * @returns {Promise<object>} AI analysis
   */
  async analyzeMarket(marketData, question = null) {
    const systemPrompt = `You are a cryptocurrency market analyst. Analyze the provided market data and give insights about price trends, support/resistance levels, and trading recommendations. Be concise and data-driven.`;
    
    let userPrompt = `Market Data:\n${JSON.stringify(marketData, null, 2)}`;
    if (question) {
      userPrompt += `\n\nSpecific Question: ${question}`;
    }

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    return await this.chat(messages, { temperature: 0.3 });
  }

  /**
   * Get trading advice based on portfolio
   * @param {object} portfolio - User's portfolio data
   * @param {object} marketConditions - Current market conditions
   * @returns {Promise<object>} Trading advice
   */
  async getTradingAdvice(portfolio, marketConditions) {
    const systemPrompt = `You are a professional cryptocurrency trading advisor. Provide balanced, risk-aware trading advice based on the user's portfolio and current market conditions. Always include risk warnings.`;
    
    const userPrompt = `Portfolio:\n${JSON.stringify(portfolio, null, 2)}\n\nMarket Conditions:\n${JSON.stringify(marketConditions, null, 2)}\n\nWhat trading actions would you recommend?`;

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    return await this.chat(messages, { temperature: 0.5, maxTokens: 500 });
  }

  /**
   * Summarize transaction history
   * @param {array} transactions - Array of transactions
   * @returns {Promise<object>} Summary
   */
  async summarizeTransactions(transactions) {
    const systemPrompt = `You are a financial analyst. Summarize the trading history and provide insights about trading patterns, performance, and suggestions for improvement.`;
    
    const userPrompt = `Trading History:\n${JSON.stringify(transactions, null, 2)}\n\nProvide a brief summary and analysis.`;

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    return await this.chat(messages, { temperature: 0.4, maxTokens: 800 });
  }

  /**
   * Generate market insight based on candlestick data
   * @param {array} candlestickData - Candlestick data
   * @param {string} symbol - Trading symbol
   * @param {string} period - Time period
   * @returns {Promise<object>} Market insight
   */
  async analyzeCandlesticks(candlestickData, symbol, period) {
    const systemPrompt = `You are a technical analyst specializing in candlestick pattern analysis. Identify key patterns, trends, and provide actionable insights.`;
    
    // Simplify data for API (only last 20 candles to save tokens)
    const recentData = candlestickData.slice(-20).map(candle => ({
      time: new Date(candle.x).toISOString(),
      open: candle.y[0],
      high: candle.y[1],
      low: candle.y[2],
      close: candle.y[3]
    }));

    const userPrompt = `Symbol: ${symbol.toUpperCase()}\nPeriod: ${period}\n\nRecent Candlestick Data:\n${JSON.stringify(recentData, null, 2)}\n\nAnalyze the trend and patterns.`;

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    return await this.chat(messages, { temperature: 0.3, maxTokens: 600 });
  }

  /**
   * Ask a general trading question
   * @param {string} question - User's question
   * @param {object} context - Optional context data
   * @returns {Promise<object>} AI response
   */
  async askQuestion(question, context = null) {
    const systemPrompt = `You are a helpful cryptocurrency trading assistant. Answer questions about crypto trading, market analysis, and investment strategies. Be informative but include appropriate risk warnings.`;
    
    let userPrompt = question;
    if (context) {
      userPrompt = `Context:\n${JSON.stringify(context, null, 2)}\n\nQuestion: ${question}`;
    }

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    return await this.chat(messages, { temperature: 0.7, maxTokens: 800 });
  }

  /**
   * Check if service is configured
   * @returns {boolean} Configuration status
   */
  isConfigured() {
    return !!this.apiKey;
  }

  /**
   * Update configuration
   * @param {object} config - New configuration
   */
  updateConfig(config) {
    if (config.apiKey) this.apiKey = config.apiKey;
    if (config.model) this.defaultModel = config.model;
    if (config.maxTokens) this.maxTokens = config.maxTokens;
    if (config.temperature !== undefined) this.temperature = config.temperature;
    
    console.log('✅ OpenAI configuration updated');
  }
}

// Create singleton instance
const openAIService = new OpenAIService();

module.exports = openAIService;

