// Reference receiver for the line-delimited JSON protocol.
// Install ArduinoJson 7.x. Replace handleClassification() with real motor logic.
#include <ArduinoJson.h>

uint32_t lastAcceptedId = 0;

void handleClassification(const char* label, float confidence) {
  // TODO: map unripe / semi_ripe / fully_ripe to the physical sorter.
  (void)label;
  (void)confidence;
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  if (!Serial.available()) return;

  String line = Serial.readStringUntil('\n');
  JsonDocument input;
  DeserializationError error = deserializeJson(input, line);
  JsonDocument output;

  if (error || !input["id"].is<uint32_t>() || !input["class"].is<const char*>()) {
    output["id"] = input["id"] | 0;
    output["status"] = "invalid";
  } else {
    uint32_t id = input["id"];
    const char* label = input["class"];
    float confidence = input["confidence"] | 0.0f;
    if (id != lastAcceptedId) {
      handleClassification(label, confidence);
      lastAcceptedId = id;
    }
    output["id"] = id;
    output["status"] = "accepted";
  }

  serializeJson(output, Serial);
  Serial.println();
}

