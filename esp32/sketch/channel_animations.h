/**
 * @file channel_animations.h
 * @brief Multi-Channel OLED Animation Engine for 0.96" SSD1306 (128x64 I2C)
 *
 * Implements 5 Dedicated Channel Animations:
 *  - Channel 1 (Hex 0x010): Procedural Expressive Robot Eyes (Vector/EMO style)
 *                          Smooth blinking, organic gaze saccades, 7 fluid expressions:
 *                          Neutral, Happy, Angry, Surprised, Sleepy, Excited, Sad.
 *  - Channel 2 (Hex 0x810): "Rathidama" Romantic Anime Couple Pixel-Art Animation
 *                          From GSN Creations reference (https://youtube.com/shorts/IDxfa5i8yYI),
 *                          featuring blinking eyes, smiling expressions, and dynamic floating love hearts.
 *  - Channel 3 (Hex 0x410): Futuristic Cyberpunk Robot HUD
 *                          Segmented rotating circular core, 8-band audio equalizer, and live telemetry.
 *  - Channel 4 (Hex 0xC10): Arc-Reactor HUD + Typewriter Boot Sequence (from reactor_hud.ino)
 *                          Rotating spokes, pulsing core, orbiting dot, scanline, and typewriter text.
 *  - Channel 5 (Hex 0x210): Animated Armored Helmet HUD (from helmet_open.ino)
 *                          Faceplate lifts open with smooth easing, reveals face inside,
 *                          blinking eyes, OPEN/LOCK status, and percentage readout.
 *
 * Architecture:
 *  - Non-blocking state machine driven strictly by millis() (~30-40 FPS).
 *  - Runs in continuous loop for the selected channel until another channel is selected.
 *  - High-visibility OSD Overlay for Volume Progress Bar and Channel Banners.
 *  - Zero dynamic heap allocation; bitmaps stored in PROGMEM.
 */

#ifndef CHANNEL_ANIMATIONS_H
#define CHANNEL_ANIMATIONS_H

#include <Arduino.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// =============================================================================
// 1. BITMAP ASSETS (PROGMEM) - 128x64 Rathidama Couple Art
// =============================================================================
#include "rathidama_bitmap.inc"

// =============================================================================
// 2. ROBOT EYES EXPRESSION ENUMS & CONFIGURATION
// =============================================================================
enum RobotExpression {
    EXPR_NEUTRAL = 0,
    EXPR_HAPPY,
    EXPR_SURPRISED,
    EXPR_ANGRY,
    EXPR_SLEEPY,
    EXPR_EXCITED,
    EXPR_SAD,
    EXPR_COUNT
};

struct RobotEyesConfig {
    int eyeWidth       = 30;     // Default eye width in pixels
    int eyeHeight      = 38;     // Default eye height in pixels
    int cornerRadius   = 8;      // Corner roundness for soft organic look
    int eyeSpacing     = 18;     // Gap between the two eyes
    int centerY        = 32;     // Vertical center on 64px display
    int maxLookX       = 14;     // Maximum horizontal gaze travel (+/- pixels)
    int maxLookY       = 6;      // Maximum vertical gaze travel (+/- pixels)
    unsigned long blinkIntervalMin = 2500;
    unsigned long blinkIntervalMax = 5500;
};

// =============================================================================
// 3. INTERNAL ANIMATION STATE
// =============================================================================
static RobotEyesConfig robotCfg;

// Robot Eyes Dynamic State (Channel 1)
static float currentEyeWidth   = 30.0f;
static float currentEyeHeight  = 38.0f;
static float currentLookX      = 0.0f;
static float currentLookY      = 0.0f;
static float targetLookX       = 0.0f;
static float targetLookY       = 0.0f;
static float blinkFactor       = 1.0f;

static RobotExpression currentExpr = EXPR_NEUTRAL;
static RobotExpression targetExpr  = EXPR_NEUTRAL;
static unsigned long lastExpressionChange = 0;
static unsigned long expressionDuration   = 4000;

enum BlinkState { BLINK_IDLE, BLINK_CLOSING, BLINK_CLOSED, BLINK_OPENING };
static BlinkState blinkState = BLINK_IDLE;
static unsigned long nextBlinkTime = 3000;
static unsigned long blinkStateStartTime = 0;
static unsigned long nextGazeTime = 2000;

// Channel 2 (Rathidama Couple) Dynamic Floating Hearts
struct FloatingHeart {
    float x;
    float y;
    float speedY;
    float wobbleSpeed;
    float wobblePhase;
    int size;
    bool active;
};
#define MAX_HEARTS 5
static FloatingHeart hearts[MAX_HEARTS];
static unsigned long lastHeartSpawn = 0;
static unsigned long lastBoyBlink = 0;
static bool boyBlinking = false;

// Channel 3 (Sci-Fi HUD) Dynamic State
static float radarAngle = 0.0f;
static int eqHeights[8] = { 10, 14, 20, 18, 12, 22, 16, 8 };
static int eqDirections[8] = { 1, -1, 1, -1, 1, -1, 1, -1 };
static unsigned long lastEqUpdate = 0;

// Channel 4 (Reactor HUD + Typewriter) Dynamic State
static float reactorAngle = 0.0f;
static const char* reactorLines[] = { "SUIT", "LINK", "POWER", "100%", "READY" };
static const int REACTOR_LINE_COUNT = 5;
static const uint16_t CHAR_MS = 110;
static const uint16_t HOLD_MS = 1200;
static int rLineIdx = 0, rCharIdx = 0;
static uint32_t rLastChar = 0, rHoldUntil = 0;

// Channel 5 (Armored Helmet) Dynamic Timeline
static const uint32_t HELMET_T_CLOSED  = 1200;
static const uint32_t HELMET_T_OPENING = 900;
static const uint32_t HELMET_T_OPEN    = 1800;
static const uint32_t HELMET_T_CLOSING = 900;
static const uint32_t HELMET_T_TOTAL   = HELMET_T_CLOSED + HELMET_T_OPENING + HELMET_T_OPEN + HELMET_T_CLOSING; // 4800ms

// On-Screen Display (OSD) Overlay State
static String osdText = "";
static unsigned long osdExpiry = 0;
static int osdVolume = -1;
static bool osdMuted = false;

// General Frame Timing
static unsigned long lastFrameTime = 0;
static const unsigned long FRAME_INTERVAL_MS = 30; // ~33 FPS

// =============================================================================
// 4. OSD (ON-SCREEN DISPLAY) OVERLAY HELPERS
// =============================================================================
inline void triggerChannelOsd(int ch) {
    if (ch == 1)      osdText = "CH 1: ROBO-EYES";
    else if (ch == 2) osdText = "CH 2: RATHIDAMA";
    else if (ch == 3) osdText = "CH 3: EDITH-HUD";
    else if (ch == 4) osdText = "CH 4: REACTOR-HUD";
    else if (ch == 5) osdText = "CH 5: HELMET-HUD";
    else              osdText = "CH: " + String(ch);

    osdVolume = -1; // Prioritize channel text
    osdExpiry = millis() + 1800;
}

inline void triggerVolumeOsd(int vol, bool isMuted) {
    osdVolume = constrain(vol, 0, 100);
    osdMuted = isMuted;
    osdText = ""; // Clear channel banner so volume bar shows cleanly
    osdExpiry = millis() + 3000;
}

inline void triggerLinkBrokenOsd() {
    osdText = "NO IR: TX REMOVED";
    osdVolume = -1;
    osdExpiry = millis() + 2500;
}

// =============================================================================
// 5. CHANNEL 1: EXPRESSIVE ROBOT EYES ENGINE
// =============================================================================
inline void setRobotExpression(RobotExpression expr, unsigned long durationMs = 4000) {
    targetExpr = expr;
    expressionDuration = durationMs;
    lastExpressionChange = millis();
}

static void updateRobotEyesLogic(unsigned long now) {
    // 1. Natural Idle Look-Around Saccades
    if (now >= nextGazeTime) {
        int r = random(100);
        if (r < 40) {
            targetLookX = 0;
            targetLookY = 0;
        } else if (r < 65) {
            targetLookX = (random(2) == 0 ? -1 : 1) * random(6, robotCfg.maxLookX + 1);
            targetLookY = random(-2, 3);
        } else if (r < 85) {
            targetLookX = random(-4, 5);
            targetLookY = (random(2) == 0 ? -1 : 1) * random(3, robotCfg.maxLookY + 1);
        } else {
            targetLookX = (random(2) == 0 ? -1 : 1) * random(4, 10);
            targetLookY = (random(2) == 0 ? -1 : 1) * random(2, 5);
        }
        nextGazeTime = now + random(1500, 4000);
    }

    currentLookX += (targetLookX - currentLookX) * 0.22f;
    currentLookY += (targetLookY - currentLookY) * 0.22f;

    // 2. Autonomous Blinking State Machine
    switch (blinkState) {
        case BLINK_IDLE:
            if (now >= nextBlinkTime) {
                blinkState = BLINK_CLOSING;
                blinkStateStartTime = now;
            }
            break;
        case BLINK_CLOSING: {
            unsigned long elapsed = now - blinkStateStartTime;
            if (elapsed >= 55) {
                blinkFactor = 0.05f;
                blinkState = BLINK_CLOSED;
                blinkStateStartTime = now;
            } else {
                blinkFactor = 1.0f - ((float)elapsed / 55.0f);
            }
            break;
        }
        case BLINK_CLOSED: {
            blinkFactor = 0.05f;
            if (now - blinkStateStartTime >= 30) {
                blinkState = BLINK_OPENING;
                blinkStateStartTime = now;
            }
            break;
        }
        case BLINK_OPENING: {
            unsigned long elapsed = now - blinkStateStartTime;
            if (elapsed >= 70) {
                blinkFactor = 1.0f;
                blinkState = BLINK_IDLE;
                if (random(100) < 18) {
                    nextBlinkTime = now + random(150, 350);
                } else {
                    nextBlinkTime = now + random(robotCfg.blinkIntervalMin, robotCfg.blinkIntervalMax);
                }
            } else {
                blinkFactor = (float)elapsed / 70.0f;
            }
            break;
        }
    }

    // 3. Autonomous Expression Cycling
    if (now - lastExpressionChange > expressionDuration) {
        lastExpressionChange = now;
        int next = (int)currentExpr + 1;
        if (next >= EXPR_COUNT) next = 0;
        targetExpr = (RobotExpression)next;
        expressionDuration = random(3000, 6000);
    }
    currentExpr = targetExpr;
}

static void drawSingleEye(Adafruit_SSD1306 &oled, int cx, int cy, int w, int h, int rad, bool isLeft) {
    if (h < 2) {
        oled.drawFastHLine(cx - w / 2, cy, w, SSD1306_WHITE);
        return;
    }

    int left = cx - w / 2;
    int top  = cy - h / 2;
    int safeRad = min(rad, min(w, h) / 2);

    oled.fillRoundRect(left, top, w, h, safeRad, SSD1306_WHITE);

    switch (currentExpr) {
        case EXPR_HAPPY: {
            int cutH = h * 0.45f;
            oled.fillCircle(cx, top + h + (cutH / 2), w * 0.65f, SSD1306_BLACK);
            break;
        }
        case EXPR_ANGRY: {
            int cutH = h * 0.45f;
            if (isLeft) {
                oled.fillTriangle(left, top - 2, left + w + 2, top - 2, left + w + 2, top + cutH, SSD1306_BLACK);
            } else {
                oled.fillTriangle(left - 2, top - 2, left + w + 2, top - 2, left - 2, top + cutH, SSD1306_BLACK);
            }
            break;
        }
        case EXPR_SAD: {
            int cutH = h * 0.40f;
            if (isLeft) {
                oled.fillTriangle(left - 2, top - 2, left + w + 2, top - 2, left - 2, top + cutH, SSD1306_BLACK);
            } else {
                oled.fillTriangle(left - 2, top - 2, left + w + 2, top - 2, left + w + 2, top + cutH, SSD1306_BLACK);
            }
            break;
        }
        case EXPR_SLEEPY: {
            int droopH = h * 0.50f;
            oled.fillRect(left - 1, top - 1, w + 2, droopH, SSD1306_BLACK);
            oled.drawFastHLine(left, top + droopH, w, SSD1306_WHITE);
            break;
        }
        case EXPR_SURPRISED: {
            int pupilR = min(w, h) / 5;
            oled.fillCircle(cx, cy, pupilR, SSD1306_BLACK);
            oled.drawPixel(cx + pupilR / 2, cy - pupilR / 2, SSD1306_WHITE);
            break;
        }
        case EXPR_EXCITED: {
            int sz = 3;
            oled.drawFastHLine(cx - sz, cy, sz * 2 + 1, SSD1306_BLACK);
            oled.drawFastVLine(cx, cy - sz, sz * 2 + 1, SSD1306_BLACK);
            oled.drawPixel(cx + 1, cy - 1, SSD1306_WHITE);
            break;
        }
        case EXPR_NEUTRAL:
        default: {
            oled.drawPixel(left + safeRad, top + safeRad, SSD1306_BLACK);
            break;
        }
    }
}

static void drawRobotEyesAnimation(Adafruit_SSD1306 &oled, unsigned long now) {
    updateRobotEyesLogic(now);

    float targetW = robotCfg.eyeWidth;
    float targetH = robotCfg.eyeHeight;

    if (currentExpr == EXPR_SURPRISED) {
        targetW = robotCfg.eyeWidth + 4;
        targetH = robotCfg.eyeHeight + 8;
    } else if (currentExpr == EXPR_SLEEPY) {
        targetH = robotCfg.eyeHeight - 8;
    } else if (currentExpr == EXPR_EXCITED) {
        targetW = robotCfg.eyeWidth + 2;
        targetH = robotCfg.eyeHeight + 4;
    }

    targetH = max(1.0f, targetH * blinkFactor);

    currentEyeWidth  += (targetW - currentEyeWidth) * 0.25f;
    currentEyeHeight += (targetH - currentEyeHeight) * 0.25f;

    int baseCenterX_L = 64 - (robotCfg.eyeSpacing / 2) - ((int)currentEyeWidth / 2);
    int baseCenterX_R = 64 + (robotCfg.eyeSpacing / 2) + ((int)currentEyeWidth / 2);
    int baseCenterY   = robotCfg.centerY;

    if (currentExpr == EXPR_EXCITED) {
        baseCenterY += (int)(sin(now * 0.015f) * 2.5f);
    }

    int leftEyeX  = baseCenterX_L + (int)currentLookX;
    int rightEyeX = baseCenterX_R + (int)currentLookX;
    int eyesY     = baseCenterY   + (int)currentLookY;

    drawSingleEye(oled, leftEyeX, eyesY, (int)currentEyeWidth, (int)currentEyeHeight, robotCfg.cornerRadius, true);
    drawSingleEye(oled, rightEyeX, eyesY, (int)currentEyeWidth, (int)currentEyeHeight, robotCfg.cornerRadius, false);

    if (currentExpr == EXPR_SLEEPY) {
        int zPhase = (now / 350) % 4;
        oled.setTextSize(1);
        oled.setTextColor(SSD1306_WHITE);
        if (zPhase >= 1) { oled.setCursor(108, 12); oled.print(F("z")); }
        if (zPhase >= 2) { oled.setCursor(116, 6);  oled.print(F("Z")); }
    }
}

// =============================================================================
// 6. CHANNEL 2: "RATHIDAMA" COUPLE PIXEL ART SONG ANIMATION
// =============================================================================
static void drawPixelHeart(Adafruit_SSD1306 &oled, int x, int y, int size) {
    if (size <= 1) {
        oled.drawPixel(x - 1, y - 1, SSD1306_WHITE);
        oled.drawPixel(x + 1, y - 1, SSD1306_WHITE);
        oled.drawFastHLine(x - 1, y, 3, SSD1306_WHITE);
        oled.drawPixel(x, y + 1, SSD1306_WHITE);
    } else {
        oled.drawFastHLine(x - 2, y - 2, 2, SSD1306_WHITE);
        oled.drawFastHLine(x + 1, y - 2, 2, SSD1306_WHITE);
        oled.drawFastHLine(x - 2, y - 1, 5, SSD1306_WHITE);
        oled.drawFastHLine(x - 2, y, 5, SSD1306_WHITE);
        oled.drawFastHLine(x - 1, y + 1, 3, SSD1306_WHITE);
        oled.drawPixel(x, y + 2, SSD1306_WHITE);
    }
}

static void drawCoupleAnimation(Adafruit_SSD1306 &oled, unsigned long now) {
    oled.drawBitmap(0, 0, epd_bitmap_rathidama_couple, 128, 64, SSD1306_WHITE);

    if (now - lastBoyBlink > 3500) {
        lastBoyBlink = now;
        boyBlinking = true;
    }
    if (boyBlinking) {
        if (now - lastBoyBlink < 120) {
            oled.fillRect(39, 29, 6, 4, SSD1306_BLACK);
            oled.drawFastHLine(39, 31, 6, SSD1306_WHITE);
            oled.fillRect(51, 29, 6, 4, SSD1306_BLACK);
            oled.drawFastHLine(51, 31, 6, SSD1306_WHITE);
        } else {
            boyBlinking = false;
        }
    }

    if (now - lastHeartSpawn > 750) {
        lastHeartSpawn = now;
        for (int i = 0; i < MAX_HEARTS; i++) {
            if (!hearts[i].active) {
                hearts[i].active = true;
                hearts[i].x = random(92, 115);
                hearts[i].y = 48;
                hearts[i].speedY = random(10, 22) / 10.0f;
                hearts[i].wobbleSpeed = random(20, 45) / 10.0f;
                hearts[i].wobblePhase = random(0, 628) / 100.0f;
                hearts[i].size = random(1, 3);
                break;
            }
        }
    }

    for (int i = 0; i < MAX_HEARTS; i++) {
        if (hearts[i].active) {
            hearts[i].y -= hearts[i].speedY;
            float wobbleX = hearts[i].x + sin((now * 0.005f * hearts[i].wobbleSpeed) + hearts[i].wobblePhase) * 4.0f;

            if (hearts[i].y < 2) {
                oled.drawPixel((int)wobbleX, 2, SSD1306_WHITE);
                oled.drawPixel((int)wobbleX - 1, 1, SSD1306_WHITE);
                oled.drawPixel((int)wobbleX + 1, 1, SSD1306_WHITE);
                hearts[i].active = false;
            } else {
                drawPixelHeart(oled, (int)wobbleX, (int)hearts[i].y, hearts[i].size);
            }
        }
    }

    int notePhase = (now / 500) % 3;
    int noteY = 8 - notePhase;
    oled.drawPixel(8, noteY, SSD1306_WHITE);
    oled.drawFastVLine(9, noteY - 4, 5, SSD1306_WHITE);
    oled.drawFastHLine(9, noteY - 4, 3, SSD1306_WHITE);
}

// =============================================================================
// 7. CHANNEL 3: FUTURISTIC SCI-FI ROBOT / CYBERPUNK HUD
// =============================================================================
static void drawSciFiHudAnimation(Adafruit_SSD1306 &oled, unsigned long now, float temp, float hum) {
    radarAngle += 0.08f;
    if (radarAngle >= 6.28318f) radarAngle -= 6.28318f;

    int cx = 64;
    int cy = 32;

    oled.drawCircle(cx, cy, 14, SSD1306_WHITE);
    oled.drawCircle(cx, cy, 19, SSD1306_WHITE);
    oled.fillCircle(cx, cy, 3, SSD1306_WHITE);

    for (int i = 0; i < 6; i++) {
        float a = radarAngle + (i * 1.047f);
        int x1 = cx + (int)(cos(a) * 14.0f);
        int y1 = cy + (int)(sin(a) * 14.0f);
        int x2 = cx + (int)(cos(a) * 19.0f);
        int y2 = cy + (int)(sin(a) * 19.0f);
        oled.drawLine(x1, y1, x2, y2, SSD1306_WHITE);
    }

    if (now - lastEqUpdate > 65) {
        lastEqUpdate = now;
        for (int i = 0; i < 8; i++) {
            eqHeights[i] += eqDirections[i] * random(2, 5);
            if (eqHeights[i] > 26) { eqHeights[i] = 26; eqDirections[i] = -1; }
            if (eqHeights[i] < 4)  { eqHeights[i] = 4;  eqDirections[i] = 1;  }
        }
    }

    for (int i = 0; i < 4; i++) {
        int bx = 6 + (i * 8);
        int bh = eqHeights[i];
        int by = 50 - bh;
        oled.fillRect(bx, by, 5, bh, SSD1306_WHITE);
        oled.drawPixel(bx + 2, by - 2, SSD1306_WHITE);
    }

    for (int i = 0; i < 4; i++) {
        int bx = 90 + (i * 8);
        int bh = eqHeights[i + 4];
        int by = 50 - bh;
        oled.fillRect(bx, by, 5, bh, SSD1306_WHITE);
        oled.drawPixel(bx + 2, by - 2, SSD1306_WHITE);
    }

    oled.drawFastHLine(2, 2, 8, SSD1306_WHITE);
    oled.drawFastVLine(2, 2, 8, SSD1306_WHITE);
    oled.drawFastHLine(117, 2, 8, SSD1306_WHITE);
    oled.drawFastVLine(125, 2, 8, SSD1306_WHITE);
    oled.drawFastHLine(2, 61, 8, SSD1306_WHITE);
    oled.drawFastVLine(2, 54, 8, SSD1306_WHITE);
    oled.drawFastHLine(117, 61, 8, SSD1306_WHITE);
    oled.drawFastVLine(125, 54, 8, SSD1306_WHITE);

    oled.setTextSize(1);
    oled.setTextColor(SSD1306_WHITE);
    oled.setCursor(14, 4);
    oled.print(F("EDITH // CORE"));

    oled.setCursor(76, 4);
    if (!isnan(temp) && !isnan(hum) && temp > -40.0f && hum >= 0.0f) {
        oled.printf("%.0fC %.0f%%", temp, hum);
    } else {
        oled.print(F("--C --%"));
    }

    oled.setCursor(34, 54);
    int scanPhase = (now / 300) % 3;
    if (scanPhase == 0)      oled.print(F("SYS: LOCKED"));
    else if (scanPhase == 1) oled.print(F("SYS: SYNCED"));
    else                     oled.print(F("SYS: ONLINE"));
}

// =============================================================================
// 8. CHANNEL 4: ARC-REACTOR HUD + TYPEWRITER BOOT TEXT (reactor_hud.ino)
// =============================================================================
static void drawReactorHudAnimation(Adafruit_SSD1306 &oled, unsigned long now) {
    const int CX = 96, CY = 32;

    // 1. Arc-Reactor on the right
    reactorAngle += 0.06f;
    if (reactorAngle >= 6.28318f) reactorAngle -= 6.28318f;

    oled.drawCircle(CX, CY, 30, SSD1306_WHITE);
    oled.drawCircle(CX, CY, 28, SSD1306_WHITE);

    for (int i = 0; i < 10; i++) {
        float t = reactorAngle + i * (6.2831853f / 10.0f);
        int x1 = CX + (int)(cos(t) * 15.0f), y1 = CY + (int)(sin(t) * 15.0f);
        int x2 = CX + (int)(cos(t) * 25.0f), y2 = CY + (int)(sin(t) * 25.0f);
        oled.drawLine(x1, y1, x2, y2, SSD1306_WHITE);
    }

    oled.drawCircle(CX, CY, 14, SSD1306_WHITE);

    int pulse = 5 + (int)(3 * sin(reactorAngle * 3));
    oled.fillCircle(CX, CY, pulse, SSD1306_WHITE);

    int ox = CX + (int)(cos(-reactorAngle * 2) * 21.0f);
    int oy = CY + (int)(sin(-reactorAngle * 2) * 21.0f);
    oled.fillCircle(ox, oy, 2, SSD1306_INVERSE);

    // 2. Typewriter boot text on the left
    if (now >= rHoldUntil) {
        if (rCharIdx < (int)strlen(reactorLines[rLineIdx])) {
            if (now - rLastChar > CHAR_MS) { rCharIdx++; rLastChar = now; }
        } else {
            rHoldUntil = now + HOLD_MS;
            rLineIdx++;
            rCharIdx = 0;
            if (rLineIdx >= REACTOR_LINE_COUNT) rLineIdx = 0;
        }
    }

    oled.setTextSize(2);
    oled.setTextColor(SSD1306_WHITE);

    int firstVisible = max(0, rLineIdx - 1);
    for (int i = firstVisible; i <= rLineIdx && i < REACTOR_LINE_COUNT; i++) {
        int row = i - firstVisible;
        oled.setCursor(2, 8 + row * 24);
        String s = reactorLines[i];
        if (i == rLineIdx) s = s.substring(0, rCharIdx);
        oled.print(s);
    }

    // Blinking cursor
    if (((now / 400) % 2 == 0) && rLineIdx < REACTOR_LINE_COUNT) {
        int row = rLineIdx - max(0, rLineIdx - 1);
        oled.fillRect(2 + rCharIdx * 12, 8 + row * 24 + 14, 10, 2, SSD1306_WHITE);
    }

    // Sweeping scan line
    oled.drawFastHLine(0, (now / 25) % 64, 128, SSD1306_INVERSE);
}

// =============================================================================
// 9. CHANNEL 5: ARMORED HELMET OPEN / REVEAL FACE HUD (helmet_open.ino)
// =============================================================================
static inline float smoothEasing(float x) {
    return x * x * (3.0f - 2.0f * x);
}

static void drawHelmetAnimation(Adafruit_SSD1306 &oled, unsigned long now) {
    const int CX = 64;
    uint32_t t = now % HELMET_T_TOTAL;
    float p;
    bool moving = true;

    if (t < HELMET_T_CLOSED) {
        p = 0.0f; moving = false;
    } else if (t < HELMET_T_CLOSED + HELMET_T_OPENING) {
        p = smoothEasing((t - HELMET_T_CLOSED) / (float)HELMET_T_OPENING);
    } else if (t < HELMET_T_CLOSED + HELMET_T_OPENING + HELMET_T_OPEN) {
        p = 1.0f; moving = false;
    } else {
        p = 1.0f - smoothEasing((t - (HELMET_T_CLOSED + HELMET_T_OPENING + HELMET_T_OPEN)) / (float)HELMET_T_CLOSING);
    }

    // Outer helmet shell
    oled.fillRoundRect(CX - 28, 2, 56, 60, 16, SSD1306_WHITE);

    // Hinge dots and cheek lines
    oled.fillCircle(CX - 24, 28, 1, SSD1306_BLACK);
    oled.fillCircle(CX + 24, 28, 1, SSD1306_BLACK);
    oled.drawFastVLine(CX - 23, 40, 14, SSD1306_BLACK);
    oled.drawFastVLine(CX + 23, 40, 14, SSD1306_BLACK);

    // Face cavity (black)
    oled.fillRoundRect(CX - 19, 20, 38, 38, 8, SSD1306_BLACK);

    // Face inside (visible once faceplate lifts)
    bool blink = ((now / 100) % 30) == 0;
    if (!blink) {
        oled.fillRect(CX - 14, 32, 9, 3, SSD1306_WHITE);
        oled.fillRect(CX + 5,  32, 9, 3, SSD1306_WHITE);
    }
    oled.drawFastVLine(CX, 37, 7, SSD1306_WHITE);
    oled.drawFastHLine(CX - 6, 51, 12, SSD1306_WHITE);

    // Faceplate: anchored at top, shrinks upward as it opens
    int h = (int)(38.0f * (1.0f - p));
    if (h > 2) {
        oled.fillRoundRect(CX - 19, 20, 38, h, min(8, h / 2), SSD1306_WHITE);
        oled.drawRoundRect(CX - 19, 20, 38, h, min(8, h / 2), SSD1306_BLACK);

        if (h > 16) {
            oled.fillRect(CX - 15, 30, 12, 3, SSD1306_BLACK);
            oled.fillRect(CX + 3,  30, 12, 3, SSD1306_BLACK);
        }
        if (h > 32) {
            oled.drawFastHLine(CX - 7, 46, 14, SSD1306_BLACK);
            oled.drawFastHLine(CX - 7, 49, 14, SSD1306_BLACK);
            oled.drawFastHLine(CX - 7, 52, 14, SSD1306_BLACK);
        }
    }

    // Side HUD indicators
    oled.setTextSize(1);
    oled.setTextColor(SSD1306_WHITE);

    oled.setCursor(2, 28);
    if (moving)        oled.print(p > 0.5f ? "OPEN" : "LOCK");
    else if (p > 0.5f) oled.print("OPEN");
    else               oled.print("LOCK");

    char buf[8];
    snprintf(buf, sizeof(buf), "%3d%%", (int)(p * 100.0f));
    oled.setCursor(101, 28);
    oled.print(buf);

    // Corner brackets
    oled.drawLine(0, 0, 8, 0, SSD1306_WHITE);     oled.drawLine(0, 0, 0, 8, SSD1306_WHITE);
    oled.drawLine(127, 0, 119, 0, SSD1306_WHITE); oled.drawLine(127, 0, 127, 8, SSD1306_WHITE);
    oled.drawLine(0, 63, 8, 63, SSD1306_WHITE);   oled.drawLine(0, 63, 0, 55, SSD1306_WHITE);
    oled.drawLine(127, 63, 119, 63, SSD1306_WHITE); oled.drawLine(127, 63, 127, 55, SSD1306_WHITE);
}

// =============================================================================
// 10. MASTER DISPATCHER & OSD OVERLAY COMPOSITOR
// =============================================================================
inline void updateChannelAnimation(Adafruit_SSD1306 &oled, int channel, int volume, bool isMuted, float temp = NAN, float hum = NAN) {
    unsigned long now = millis();
    if (now - lastFrameTime < FRAME_INTERVAL_MS) {
        return;
    }
    lastFrameTime = now;

    oled.clearDisplay();

    // 1. Render Active Channel Animation (Runs continuously in a loop)
    switch (channel) {
        case 1:
            drawRobotEyesAnimation(oled, now);
            break;
        case 2:
            drawCoupleAnimation(oled, now);
            break;
        case 3:
            drawSciFiHudAnimation(oled, now, temp, hum);
            break;
        case 4:
            drawReactorHudAnimation(oled, now);
            break;
        case 5:
            drawHelmetAnimation(oled, now);
            break;
        default:
            drawRobotEyesAnimation(oled, now);
            break;
    }

    // 2. High-Contrast OSD Overlay Layer (Auto-fades after timeout)
    if (now < osdExpiry) {
        if (osdVolume >= 0) {
            // Prominent, High-Visibility Centered Volume Bar HUD
            const int boxX = 6;
            const int boxY = 40;
            const int boxW = 116;
            const int boxH = 22;

            // Solid black backing mask with crisp white double-border
            oled.fillRect(boxX, boxY, boxW, boxH, SSD1306_BLACK);
            oled.drawRect(boxX, boxY, boxW, boxH, SSD1306_WHITE);
            oled.drawRect(boxX + 1, boxY + 1, boxW - 2, boxH - 2, SSD1306_WHITE);

            oled.setTextSize(1);
            oled.setTextColor(SSD1306_WHITE);

            if (osdMuted) {
                oled.setCursor(boxX + 26, boxY + 7);
                oled.print(F("[ MUTED ]"));
            } else {
                oled.setCursor(boxX + 5, boxY + 7);
                oled.printf("%2d%%", osdVolume);

                // Progress Bar Frame
                int barX = boxX + 32;
                int barY = boxY + 7;
                int barW = 74;
                int barH = 8;
                oled.drawRect(barX, barY, barW, barH, SSD1306_WHITE);

                // Fill block inside progress bar
                int fillW = (barW * constrain(osdVolume, 0, 100)) / 100;
                if (fillW > 2) {
                    oled.fillRect(barX + 2, barY + 2, fillW - 4, barH - 4, SSD1306_WHITE);
                }
            }
        } else if (osdText.length() > 0) {
            // Channel OSD Notification Banner at Top
            int textW = osdText.length() * 6;
            int boxW = textW + 14;
            int boxX = (128 - boxW) / 2;
            int boxY = 2;

            oled.fillRect(boxX, boxY, boxW, 14, SSD1306_BLACK);
            oled.drawRect(boxX, boxY, boxW, 14, SSD1306_WHITE);
            oled.setTextSize(1);
            oled.setTextColor(SSD1306_WHITE);
            oled.setCursor(boxX + 7, boxY + 3);
            oled.print(osdText);
        }
    }

    oled.display();
}

#endif // CHANNEL_ANIMATIONS_H
