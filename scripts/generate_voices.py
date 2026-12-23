"""
Generates real Russian neural character voice acting (.mp3) using Microsoft Edge Neural TTS
for all 3 seated underground table characters (Kolya-Kepka, Zhora-Klyk, Tetya Lyusya).
"""
import asyncio
import os
import edge_tts

OUT_DIR = os.path.join("public", "assets", "audio", "voices")
os.makedirs(OUT_DIR, exist_ok=True)

VOICES = {
    "kolya": ("ru-RU-DmitryNeural", "+12Hz", "+14%"),
    "zhora": ("ru-RU-DmitryNeural", "-22Hz", "-8%"),
    "lyusya": ("ru-RU-SvetlanaNeural", "-6Hz", "+6%"),
}

LINES = [
    ("kolya", "slap", "Ай! Кепка слетела! За что чапалах?!"),
    ("kolya", "fall", "Опа, халява! Ой, блин, падаю! Карты рассыпались!"),
    ("kolya", "phone", "Алло? Алло?! Да кто молчит-то?!"),
    ("kolya", "caught", "Ты чё, падла, в мои карты лезешь?!"),
    ("kolya", "konch", "Ты чё, конч?! Мои же двадцать рублей мне кинул?!"),
    ("kolya", "attack", "Лови подачу, не зевай!"),

    ("zhora", "slap", "Кхм! По башке-то зачем лупить?! Башка гудит!"),
    ("zhora", "fall", "Полтинник?! Ой, чёрт, стул поехал! Мои карты!"),
    ("zhora", "phone", "Алло? Кто звонит? Я занят, у нас партия!"),
    ("zhora", "caught", "Руки убрал от моих карт!"),
    ("zhora", "slowmo", "Вы не готовы. Я смотрю на вас всех — вы не готовы."),
    ("zhora", "attack", "Попробуй отбей вот это."),

    ("lyusya", "slap", "Батюшки! Очки чуть не слетели! Озорник!"),
    ("lyusya", "fall", "Ой, монетка! Ой-ёй, стул шатается, карты разлетелись!"),
    ("lyusya", "phone", "Алло? Алло, дед, это ты?! Не слышно!"),
    ("lyusya", "caught", "Ах ты шельмец! Всё вижу!"),
    ("lyusya", "konch", "Ты чё, с ума сошёл? Мою же монету мне обратно?!"),
    ("lyusya", "attack", "Вот тебе к чаю гостинец!"),
]


async def gen_one(char_id: str, key: str, text: str):
    voice, pitch, rate = VOICES[char_id]
    out_path = os.path.join(OUT_DIR, f"{char_id}_{key}.mp3")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 4000:
        print(f"Cached {out_path}")
        return
    for attempt in range(3):
        try:
            comm = edge_tts.Communicate(text, voice=voice, pitch=pitch, rate=rate)
            await comm.save(out_path)
            print(f"Saved {out_path} ({os.path.getsize(out_path)} bytes)")
            return
        except Exception as e:
            print(f"Retry {attempt + 1} for {out_path}: {e}")
            await asyncio.sleep(0.8)


async def main():
    for c, k, t in LINES:
        await gen_one(c, k, t)
        await asyncio.sleep(0.25)
    print(f"Generated all {len(LINES)} Russian voice acting clips!")


if __name__ == "__main__":
    asyncio.run(main())
