@echo off
REM GoldenLink phone test server.
REM Double-click: serves this project on your Wi-Fi so a phone can open/scan it.
REM Keep this window open while testing. Ctrl+C stops the server.
setlocal
cd /d "%~dp0.."
echo.
echo GoldenLink test server starting...
echo Phone URL:  http://<your-WiFi-IP>:8765/index.html
ipconfig | findstr /I "IPv4"
echo.
echo Scan phone-test-qr.png (project root) with your phone camera,
echo or type the IPv4 address above into the phone browser.
echo NOTE: if the IP changed since the QR was made, regenerate it -
echo edit APP_URL in phone-qr.html, open that page in this PC's browser,
echo and screenshot it. School/office Wi-Fi sometimes blocks device-to-device
echo traffic; a phone hotspot with this PC connected to it always works.
echo.
py -m http.server 8765 --bind 0.0.0.0
pause
