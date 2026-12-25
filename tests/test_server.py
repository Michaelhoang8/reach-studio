import threading
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from run import Handler


class StaticServerTests(unittest.TestCase):
    def test_only_app_assets_are_exposed_and_head_has_no_body(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            for path, expected in [
                ("/", 200),
                ("/worker.js", 200),
                ("/core.js", 200),
                ("/arm.js", 200),
                ("/motion.js", 200),
                ("/scene.js", 200),
                ("/vendor/graphics.js", 200),
                ("/assets/fonts/Titan.woff2", 200),
                ("/assets/fonts/Quicksand.woff2", 200),
                ("/legacy/", 200),
                ("/legacy/app.js", 200),
                ("/legacy/core.js", 200),
                ("/legacy/worker.js", 200),
                ("/legacy/style.css", 200),
                ("/.git/config", 404),
                ("/../run.py", 404),
                ("/%2e%2e/run.py", 404),
                ("/node_modules/three/build/three.module.js", 404),
                ("/package-lock.json", 404),
                ("/scripts/verify_reference.py", 404),
                ("/evidence/numerical-fixture.json", 404),
                ("/model/provenance.json", 404),
                ("/vendor/../../run.py", 404),
            ]:
                connection = HTTPConnection(*server.server_address, timeout=3)
                connection.request("GET", path)
                response = connection.getresponse()
                self.assertEqual(response.status, expected)
                body = response.read()
                self.assertEqual(len(body), int(response.headers["Content-Length"]))
                self.assertIn(
                    "connect-src 'none'", response.headers["Content-Security-Policy"]
                )
                self.assertIn(
                    "script-src 'self'", response.headers["Content-Security-Policy"]
                )
                self.assertEqual(response.headers["Cache-Control"], "no-store")
                self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
                if path.endswith(".woff2"):
                    self.assertTrue(
                        response.headers["Content-Type"].startswith("font/woff2")
                    )
                    self.assertEqual(body[:4], b"wOF2")
                if expected == 200:
                    self.assertTrue(body)
                connection.close()
            connection = HTTPConnection(*server.server_address, timeout=3)
            connection.request("GET", "/pen/")
            response = connection.getresponse()
            self.assertIn(b"Draw me something", response.read())
            policy = response.headers["Content-Security-Policy"]
            self.assertIn("default-src 'none'", policy)
            connection.close()
            connection = HTTPConnection(*server.server_address, timeout=3)
            connection.request("HEAD", "/")
            response = connection.getresponse()
            self.assertEqual(response.status, 200)
            self.assertEqual(response.read(), b"")
            connection.close()
            connection = HTTPConnection(*server.server_address, timeout=3)
            connection.request("GET", "/", headers={"Host": "example.invalid"})
            response = connection.getresponse()
            self.assertEqual(response.status, 400)
            response.read()
            connection.close()
            connection = HTTPConnection(*server.server_address, timeout=3)
            connection.putrequest("GET", "/", skip_host=True)
            connection.putheader("Host", "localhost")
            connection.putheader("Host", "localhost")
            connection.endheaders()
            response = connection.getresponse()
            self.assertEqual(response.status, 400)
            response.read()
            connection.close()
        finally:
            server.shutdown()
            server.server_close()
            thread.join()
