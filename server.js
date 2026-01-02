const WebSocket = require('ws');
const express = require('express');
const http = require('http');
const os = require('os');

// Add process error handling
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

let connectionCount = 0;
const connections = new Map();

app.use(express.json());

// HTTP endpoint for header inspection
app.get('/headers', (req, res) => {
  res.json({
    timestamp: new Date().toISOString(),
    pod: {
      name: process.env.HOSTNAME || os.hostname(),
      ip: process.env.POD_IP || 'unknown',
      node: process.env.NODE_NAME || 'unknown'
    },
    request: {
      method: req.method,
      url: req.originalUrl,
      headers: req.headers,
      remoteAddress: req.connection.remoteAddress,
      remotePort: req.connection.remotePort,
      userAgent: req.get('User-Agent'),
      host: req.get('Host'),
      xForwardedFor: req.get('X-Forwarded-For'),
      xForwardedProto: req.get('X-Forwarded-Proto'),
      xRealIp: req.get('X-Real-IP')
    },
    server: {
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      nodeVersion: process.version
    }
  });
});

app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    connections: connections.size,
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// Main UI endpoint
app.get('/', (req, res) => {
  try {
    const environment = process.env.ENVIRONMENT || 'Default';
    const fontColor = process.env.FONT_COLOR || '#333';
    console.log('Environment variable:', environment);
    console.log('Font color:', fontColor);
    
    // Escape HTML to prevent injection issues
    const safeEnvironment = environment.replace(/[<>&"]/g, function(match) {
      switch (match) {
        case '<': return '&lt;';
        case '>': return '&gt;';
        case '&': return '&amp;';
        case '"': return '&quot;';
        default: return match;
      }
    });
    
    // Validate color format (hex, rgb, or named colors)
    const safeFontColor = /^(#[0-9a-fA-F]{3,6}|rgb\([0-9\s,]+\)|[a-zA-Z]+)$/.test(fontColor) ? fontColor : '#333';
    
    res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>WebSocket Echo & Headers Test</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 20px; background: #f5f5f5; color: ${safeFontColor}; }
        .container { max-width: 1400px; margin: 0 auto; }
        .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
        .author { font-size: 16px; font-weight: bold; color: ${safeFontColor}; }
        .panel { background: white; padding: 20px; margin: 10px 0; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); color: ${safeFontColor}; }
        .grid-container { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 15px; }
        .full-width { grid-column: 1 / -1; }
        .status { padding: 10px; margin: 10px 0; border-radius: 4px; }
        .connected { background: #d4edda; color: #155724; border: 1px solid #c3e6cb; }
        .disconnected { background: #f8d7da; color: #721c24; border: 1px solid #f5c6cb; }
        button { padding: 8px 12px; margin: 5px; border: none; border-radius: 4px; cursor: pointer; font-size: 13px; }
        .btn-primary { background: #007bff; color: white; }
        .btn-secondary { background: #6c757d; color: white; }
        .btn-success { background: #28a745; color: white; }
        .btn-warning { background: #ffc107; color: black; }
        #messages { max-height: 350px; overflow-y: auto; border: 1px solid #ddd; padding: 10px; background: #f8f9fa; }
        .message { margin: 5px 0; padding: 8px; border-left: 4px solid #007bff; background: white; }
        .headers-table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 13px; }
        .headers-table th, .headers-table td { padding: 6px; text-align: left; border: 1px solid #ddd; }
        .headers-table th { background: #f8f9fa; }
        pre { background: #f8f9fa; padding: 10px; border-radius: 4px; overflow-x: auto; font-size: 11px; }
        .info-row { margin: 8px 0; font-size: 14px; }
        .watermark {
          position: fixed;
          bottom: 10px;
          right: 20px;
          color: rgba(128, 128, 128, 0.4);
          font-size: 12px;
          font-family: 'Arial', sans-serif;
          pointer-events: none;
          z-index: 1000;
          user-select: none;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>${safeEnvironment} ECHO-APP</h1>
          <div class="author">Author: Vivekananda Shenoy</div>
        </div>
        
        <div class="grid-container">
          <div class="panel">
            <h2>Connection Status</h2>
            <div id="status" class="status disconnected">Disconnected</div>
            <div class="info-row">Connection ID: <span id="connId">-</span></div>
            <div class="info-row">Connected to Pod: <span id="podName">-</span></div>
            <div class="info-row">Messages Received: <span id="msgCount">0</span></div>
            <div class="info-row">Pod IP: <span id="podIp">-</span></div>
            <div class="info-row">Node: <span id="nodeName">-</span></div>
            <div class="info-row">Client IP: <span id="clientIp">-</span></div>
            <div class="info-row">User Agent: <span id="userAgent">-</span></div>
            <div class="info-row">Host: <span id="hostName">-</span></div>
            
            <button class="btn-primary" onclick="connect()">Connect WebSocket</button>
            <button class="btn-secondary" onclick="disconnect()">Disconnect</button>
            <button class="btn-success" onclick="sendEcho()">Send Echo Test</button>
            <button class="btn-warning" onclick="sendHeaders()">Request Headers</button>
            <button class="btn-secondary" onclick="clearMessages()">Clear Messages</button>
          </div>
          
          <div class="panel">
            <h2>Persistence Test / Auto Test</h2>
            <button class="btn-success" onclick="startPersistenceTest()">Start Auto Test</button>
            <button class="btn-secondary" onclick="stopPersistenceTest()" disabled>Stop Test</button>
            <div style="margin-top: 10px;">Auto-test every: <select id="testInterval">
              <option value="1000">1 second</option>
              <option value="5000" selected>5 seconds</option>
              <option value="10000">10 seconds</option>
            </select></div>
            
            <h2 style="margin-top: 20px;">WebSocket Messages</h2>
            <div id="messages"></div>
          </div>
        </div>
        
        <div class="panel full-width">
          <h2>HTTP Headers (Current Request)</h2>
          <button class="btn-primary" onclick="loadHeaders()">Refresh Headers</button>
          <div id="httpHeaders"></div>
        </div>
      </div>
      
      <div class="watermark">Image by Vivekananda Shenoy</div>
      
      <script>
        let ws = null;
        let messageCount = 0;
        let persistenceInterval = null;
        let isAutoTestRunning = false;
        
        function connect() {
          const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
          const wsUrl = protocol + '//' + window.location.host;
          console.log('Attempting WebSocket connection to:', wsUrl);
          
          ws = new WebSocket(wsUrl);
          
          ws.onopen = () => {
            console.log('WebSocket connected successfully');
            document.getElementById('status').textContent = 'Connected';
            document.getElementById('status').className = 'status connected';
          };
          
          ws.onmessage = (event) => {
            const data = JSON.parse(event.data);
            messageCount++;
            document.getElementById('msgCount').textContent = messageCount;
            
            if (data.type === 'connection') {
              document.getElementById('connId').textContent = data.id;
              document.getElementById('podName').textContent = data.pod || '-';
              document.getElementById('podIp').textContent = data.podIp || '-';
              document.getElementById('nodeName').textContent = data.nodeName || '-';
              if (data.clientInfo) {
                document.getElementById('clientIp').textContent = data.clientInfo.clientIp || '-';
                document.getElementById('userAgent').textContent = data.clientInfo.userAgent || '-';
                document.getElementById('hostName').textContent = data.clientInfo.host || '-';
              }
            }
            
            addMessage(data);
          };
          
          ws.onclose = (event) => {
            console.log('WebSocket closed:', event.code, event.reason);
            document.getElementById('status').textContent = 'Disconnected';
            document.getElementById('status').className = 'status disconnected';
            document.getElementById('connId').textContent = '-';
            document.getElementById('podName').textContent = '-';
            document.getElementById('podIp').textContent = '-';
            document.getElementById('nodeName').textContent = '-';
            document.getElementById('clientIp').textContent = '-';
            document.getElementById('userAgent').textContent = '-';
            document.getElementById('hostName').textContent = '-';
            
            // Stop auto test if running when connection closes
            if (isAutoTestRunning) {
              stopPersistenceTest();
            }
          };
          
          ws.onerror = (error) => {
            console.error('WebSocket error:', error);
            addMessage({type: 'error', message: 'WebSocket error occurred'});
          };
        }
        
        function disconnect() {
          if (ws) ws.close();
        }
        
        function sendEcho() {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type: 'echo', 
              message: 'Hello from client!',
              timestamp: new Date().toISOString()
            }));
          }
        }
        
        function sendHeaders() {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({type: 'get-headers'}));
          }
        }
        
        function addMessage(data) {
          const div = document.createElement('div');
          div.className = 'message';
          div.innerHTML = '<pre>' + JSON.stringify(data, null, 2) + '</pre>';
          
          // Insert new message at the top instead of bottom
          const messagesContainer = document.getElementById('messages');
          messagesContainer.insertBefore(div, messagesContainer.firstChild);
        }
        
        function clearMessages() {
          document.getElementById('messages').innerHTML = '';
          messageCount = 0;
          document.getElementById('msgCount').textContent = '0';
        }
        
        async function loadHeaders() {
          try {
            const response = await fetch('/headers');
            const data = await response.json();
            
            // Update Connection Status section with current HTTP request details
            document.getElementById('podIp').textContent = data.pod.ip || '-';
            document.getElementById('nodeName').textContent = data.pod.node || '-';
            document.getElementById('clientIp').textContent = (data.request.xForwardedFor || data.request.remoteAddress) || '-';
            document.getElementById('userAgent').textContent = data.request.userAgent || '-';
            document.getElementById('hostName').textContent = data.request.host || '-';
            
            let html = '<h3>All Headers</h3>';
            html += '<table class="headers-table">';
            html += '<tr><th>Header</th><th>Value</th></tr>';
            Object.entries(data.request.headers).forEach(([key, value]) => {
              html += '<tr><td>' + key + '</td><td>' + value + '</td></tr>';
            });
            html += '</table>';
            
            document.getElementById('httpHeaders').innerHTML = html;
          } catch (error) {
            document.getElementById('httpHeaders').innerHTML = '<p>Error loading headers: ' + error.message + '</p>';
          }
        }
        
        function startPersistenceTest() {
          if (isAutoTestRunning) {
            console.log('Auto test is already running');
            return;
          }
          
          if (!ws || ws.readyState !== WebSocket.OPEN) {
            addMessage({type: 'error', message: 'WebSocket must be connected before starting auto test'});
            return;
          }
          
          const interval = parseInt(document.getElementById('testInterval').value);
          persistenceInterval = setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
              sendEcho();
            } else {
              addMessage({type: 'test', message: 'Connection lost during persistence test'});
              stopPersistenceTest();
            }
          }, interval);
          
          isAutoTestRunning = true;
          document.querySelector('button[onclick="startPersistenceTest()"]').textContent = 'Auto Test Running...';
          document.querySelector('button[onclick="startPersistenceTest()"]').disabled = true;
          document.querySelector('button[onclick="stopPersistenceTest()"]').disabled = false;
          
          addMessage({type: 'test', message: 'Auto test started - running every ' + (interval/1000) + ' seconds'});
        }
        
        function stopPersistenceTest() {
          if (persistenceInterval) {
            clearInterval(persistenceInterval);
            persistenceInterval = null;
          }
          
          isAutoTestRunning = false;
          document.querySelector('button[onclick="startPersistenceTest()"]').textContent = 'Start Auto Test';
          document.querySelector('button[onclick="startPersistenceTest()"]').disabled = false;
          document.querySelector('button[onclick="stopPersistenceTest()"]').disabled = true;
          
          addMessage({type: 'test', message: 'Auto test stopped'});
        }
        
        window.onload = function() {
          loadHeaders();
        };
      </script>
    </body>
    </html>
  `);
  } catch (error) {
    console.error('Error in main route:', error);
    res.status(500).send('Internal Server Error: ' + error.message);
  }
});

// WebSocket connection handling
wss.on('connection', (ws, req) => {
  try {
    const connId = ++connectionCount;
    const headers = req.headers;
    const clientInfo = {
      id: connId,
      clientIp: headers['x-forwarded-for'] || headers['x-real-ip'] || req.connection.remoteAddress,
      userAgent: headers['user-agent'],
      host: headers['host'],
      origin: headers['origin'],
      allHeaders: headers,
      connected: new Date().toISOString(),
      pod: process.env.HOSTNAME || os.hostname(),
      podIp: process.env.POD_IP || 'unknown',
      nodeName: process.env.NODE_NAME || 'unknown'
    };
    
    connections.set(connId, { ws, info: clientInfo });
    
    ws.send(JSON.stringify({
      type: 'connection',
      id: connId,
      pod: process.env.HOSTNAME || os.hostname(),
      podIp: process.env.POD_IP || 'unknown',
      nodeName: process.env.NODE_NAME || 'unknown',
      message: 'WebSocket connection established',
      clientInfo: clientInfo,
      timestamp: new Date().toISOString()
    }));
    
    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString());
        
        if (data.type === 'get-headers') {
          ws.send(JSON.stringify({
            type: 'headers-response',
            headers: clientInfo.allHeaders,
            connectionInfo: clientInfo,
            serverInfo: {
              hostname: os.hostname(),
              platform: os.platform(),
              arch: os.arch(),
              nodeVersion: process.version,
              uptime: process.uptime()
            },
            timestamp: new Date().toISOString()
          }));
        } else {
          ws.send(JSON.stringify({
            type: 'echo-response',
            originalMessage: data,
            connectionId: connId,
            pod: process.env.HOSTNAME || os.hostname(),
            podIp: process.env.POD_IP || 'unknown',
            clientIp: clientInfo.clientIp,
            timestamp: new Date().toISOString()
          }));
        }
      } catch (error) {
        console.error('Error processing WebSocket message:', error);
        ws.send(JSON.stringify({
          type: 'error',
          message: 'Error processing message: ' + error.message,
          timestamp: new Date().toISOString()
        }));
      }
    });
    
    ws.on('close', () => {
      connections.delete(connId);
    });
    
    ws.on('error', (error) => {
      console.error('WebSocket error:', error);
      connections.delete(connId);
    });
  } catch (error) {
    console.error('Error in WebSocket connection handler:', error);
  }
});

const port = process.env.PORT || 3000;

// Add error handling for server startup
server.on('error', (error) => {
  console.error('Server error:', error);
  process.exit(1);
});

server.listen(port, '0.0.0.0', () => {
  console.log(`WebSocket Echo server running on port ${port}`);
  console.log(`Pod: ${process.env.HOSTNAME || 'unknown'}`);
  console.log(`Node: ${process.env.NODE_NAME || 'unknown'}`);
  console.log(`Environment: ${process.env.ENVIRONMENT || 'Default'}`);
  console.log(`Pod IP: ${process.env.POD_IP || 'unknown'}`);
}).on('error', (error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});