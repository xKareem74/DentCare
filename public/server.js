/**
 * Express server module for local network access to DentCare
 * Allows browser clients on the LAN to use the same React UI
 * by forwarding database calls over HTTP to the main process dbModule.
 */

const express = require('express');
const path = require('path');

// Write-method pattern: methods that modify data
const WRITE_PATTERN = /^(add|update|delete|upsert|set|adjust|seed|log)/;

/**
 * Start the Express server.
 * @param {object} dbModule - The database-main.js module
 * @param {number} port - Port to listen on (default 3000)
 * @param {function} onWrite - Callback when a browser client writes data (notifies Electron renderer)
 * @returns {object} { server, broadcast }
 */
function startServer(dbModule, port = 3000, onWrite) {
  const app = express();

  // SSE client connections
  const sseClients = [];

  // Debounced broadcast to avoid flooding during bulk operations
  let broadcastTimer = null;
  function broadcast() {
    if (broadcastTimer) return;
    broadcastTimer = setTimeout(() => {
      broadcastTimer = null;
      const data = `data: ${JSON.stringify({ type: 'data-changed' })}\n\n`;
      for (let i = sseClients.length - 1; i >= 0; i--) {
        try {
          sseClients[i].write(data);
        } catch (e) {
          sseClients.splice(i, 1);
        }
      }
    }, 500);
  }

  // Parse JSON request bodies (limit to 10MB for image data)
  app.use(express.json({ limit: '10mb' }));

  // Serve static files from the public directory (bundle.js, index.html, chunks, etc.)
  const publicDir = path.join(__dirname);
  app.use(express.static(publicDir));

  // SSE endpoint for real-time data sync
  app.get('/api/events', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    res.write('\n');
    sseClients.push(res);
    req.on('close', () => {
      const idx = sseClients.indexOf(res);
      if (idx !== -1) sseClients.splice(idx, 1);
    });
  });

  // Database RPC endpoint: POST /api/db/:method
  // The client sends the actual dbModule function name directly.
  app.post('/api/db/:method', (req, res) => {
    const method = req.params.method;
    const { args } = req.body || {};

    // Check that the function exists on dbModule (and isn't initDatabase)
    if (method === 'initDatabase' || typeof dbModule[method] !== 'function') {
      return res.status(404).json({ error: 'Unknown method: ' + method });
    }

    try {
      const result = dbModule[method](...(Array.isArray(args) ? args : []));
      res.json({ result: result !== undefined ? result : null });

      // If this was a write operation, broadcast to SSE clients and notify Electron
      if (WRITE_PATTERN.test(method)) {
        broadcast();
        if (typeof onWrite === 'function') onWrite();
      }
    } catch (err) {
      console.error('[Server] Error calling ' + method + ':', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // SPA fallback: serve index.html for any non-API GET request that isn't a static file
  app.get('/{*splat}', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  const server = app.listen(port, '0.0.0.0', () => {
    console.log('[INFO] Network server listening on port ' + port);
  });

  return { server, broadcast };
}

module.exports = { startServer };
