# Firmware ESP32

ESP32 không chạy model AI. Nó đọc từng dòng JSON từ USB Serial, chống xử lý lặp theo `id`, điều khiển cơ cấu và trả ACK.

`esp32_receiver/esp32_receiver.ino` là chương trình tham khảo cho Arduino framework và ArduinoJson 7.x. Hàm `handleClassification()` đang để trống cho đến khi chốt chân GPIO, loại servo/driver và trình tự băng tải.
