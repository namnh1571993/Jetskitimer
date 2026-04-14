import http.server
import os

os.chdir("/Users/namnguyen/Desktop/App WW")
handler = http.server.SimpleHTTPRequestHandler
server = http.server.HTTPServer(("", 8080), handler)
print("Server running on port 8080")
server.serve_forever()
