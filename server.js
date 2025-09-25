const WebSocket = require('ws');
const express = require('express');
const http = require('http');
const os = require('os');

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
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>WebSocket Echo & Headers Test</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 20px; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; }
        .panel { background: white; padding: 20px; margin: 10px 0; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .status { padding: 10px; margin: 10px 0; border-radius: 4px; }
        .connected { background: #d4edda; color: #155724; border: 1px solid #c3e6cb; }
        .disconnected { background: #f8d7da; color: #721c24; border: 1px solid #f5c6cb; }
        button { padding: 10px 15px; margin: 5px; border: none; border-radius: 4px; cursor: pointer; }
        .btn-primary { background: #007bff; color: white; }
        .btn-secondary { background: #6c757d; color: white; }
        .btn-success { background: #28a745; color: white; }
        .btn-warning { background: #ffc107; color: black; }
        #messages { max-height: 400px; overflow-y: auto; border: 1px solid #ddd; padding: 10px; background: #f8f9fa; }
        .message { margin: 5px 0; padding: 8px; border-left: 4px solid #007bff; background: white; }
        .headers-table { width: 100%; border-collapse: collapse; margin: 10px 0; }
        .headers-table th, .headers-table td { padding: 8px; text-align: left; border: 1px solid #ddd; }
        .headers-table th { background: #f8f9fa; }
        pre { background: #f8f9fa; padding: 15px; border-radius: 4px; overflow-x: auto; font-size: 12px; }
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
        <h1>WebSocket Echo & Headers Test</h1>
        
        <div class="panel">
          <h2>Connection Status</h2>
          <div id="status" class="status disconnected">Disconnected</div>
          <div>Connection ID: <span id="connId">-</span></div>
          <div>Connected to Pod: <span id="podName">-</span></div>
          <div>Messages Received: <span id="msgCount">0</span></div>
          
          <button class="btn-primary" onclick="connect()">Connect WebSocket</button>
          <button class="btn-secondary" onclick="disconnect()">Disconnect</button>
          <button class="btn-success" onclick="sendEcho()">Send Echo Test</button>
          <button class="btn-warning" onclick="sendHeaders()">Request Headers</button>
          <button class="btn-secondary" onclick="clearMessages()">Clear Messages</button>
        </div>
        
        <div class="panel">
          <h2>HTTP Headers (Current Request)</h2>
          <button class="btn-primary" onclick="loadHeaders()">Refresh Headers</button>
          <div id="httpHeaders"></div>
        </div>
        
        <div class="panel">
          <h2>WebSocket Messages</h2>
          <div id="messages"></div>
        </div>
        
        <div class="panel">
          <h2>Persistence Test</h2>
          <button class="btn-success" onclick="startPersistenceTest()">Start Auto Test</button>
          <button class="btn-secondary" onclick="stopPersistenceTest()">Stop Test</button>
          <div>Auto-test every: <select id="testInterval">
            <option value="1000">1 second</option>
            <option value="5000" selected>5 seconds</option>
            <option value="10000">10 seconds</option>
          </select></div>
        </div>
      </div>
      
      <div class="watermark">Image by Vivekananda Shenoy</div>
      
      <script>
        let ws = null;
        let messageCount = 0;
        let persistenceInterval = null;
        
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
              document.getElementById('podName').textContent = data.pod;
            }
            
            addMessage(data);
          };
          
          ws.onclose = (event) => {
            console.log('WebSocket closed:', event.code, event.reason);
            document.getElementById('status').textContent = 'Disconnected';
            document.getElementById('status').className = 'status disconnected';
            document.getElementById('connId').textContent = '-';
            document.getElementById('podName').textContent = '-';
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
              author: 'Vivekananda Shenoy',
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
          document.getElementById('messages').appendChild(div);
          document.getElementById('messages').scrollTop = document.getElementById('messages').scrollHeight;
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
            
            let html = '<h3>Request Details</h3>';
            html += '<table class="headers-table">';
            html += '<tr><th>Property</th><th>Value</th></tr>';
            html += '<tr><td>Pod Name</td><td>' + data.pod.name + '</td></tr>';
            html += '<tr><td>Pod IP</td><td>' + data.pod.ip + '</td></tr>';
            html += '<tr><td>Node</td><td>' + data.pod.node + '</td></tr>';
            html += '<tr><td>Client IP</td><td>' + (data.request.xForwardedFor || data.request.remoteAddress) + '</td></tr>';
            html += '<tr><td>User Agent</td><td>' + data.request.userAgent + '</td></tr>';
            html += '<tr><td>Host</td><td>' + data.request.host + '</td></tr>';
            html += '</table>';
            
            html += '<h3>All Headers</h3>';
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
          const interval = parseInt(document.getElementById('testInterval').value);
          persistenceInterval = setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
              sendEcho();
            } else {
              addMessage({type: 'test', message: 'Connection lost during persistence test'});
            }
          }, interval);
        }
        
        function stopPersistenceTest() {
          if (persistenceInterval) {
            clearInterval(persistenceInterval);
            persistenceInterval = null;
          }
        }
        
        window.onload = function() {
          loadHeaders();
        };
      </script>
    </body>
    </html>
  `);
});

// WebSocket connection handling
wss.on('connection', (ws, req) => {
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
    pod: process.env.HOSTNAME,
    podIp: process.env.POD_IP,
    nodeName: process.env.NODE_NAME
  };
  
  connections.set(connId, { ws, info: clientInfo });
  
  ws.send(JSON.stringify({
    type: 'connection',
    id: connId,
    pod: process.env.HOSTNAME,
    podIp: process.env.POD_IP,
    nodeName: process.env.NODE_NAME,
    message: 'WebSocket connection established',
    clientInfo: clientInfo,
    timestamp: new Date().toISOString()
  }));
  
  ws.on('message', (message) => {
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
        pod: process.env.HOSTNAME,
        podIp: process.env.POD_IP,
        clientIp: clientInfo.clientIp,
        timestamp: new Date().toISOString()
      }));
    }
  });
  
  ws.on('close', () => {
    connections.delete(connId);
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => {
  console.log(`WebSocket Echo server running on port ${port}`);
  console.log(`Pod: ${process.env.HOSTNAME}`);
  console.log(`Node: ${process.env.NODE_NAME}`);
});