<!--
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
-->
# Final phone test checklist

Do this on a **real phone** after deploying (docs/DEPLOY.md), ideally one Android (Chrome) and one
iPhone (Safari). It takes about 15 minutes. Tick each box; if something fails, note the phone,
browser and what happened.

Open your live address, e.g. `https://proxima.vercel.app`.

## 1. Landing page

- [ ] The page appears quickly (under ~2–3 seconds on mobile data), with no blank white flash.
- [ ] The headline goes from blurry to sharp, word by word. (Stars drift on desktop; phones skip
      that canvas so scrolling stays light.)
- [ ] Nothing sticks out sideways: swipe left/right on the page, and it shouldn't move.
- [ ] The top bar stays visible while scrolling and doesn't cover text after tapping a section.
- [ ] Scrolling feels like normal phone scrolling (no lag, no "floaty" feeling).
- [ ] Sections fade in as you scroll; none stay invisible.
- [ ] **Live demo:** type a question → **Send** → the reply streams in word by word (no example buttons).
- [ ] **Stop** while it's answering → it stops. **New demo** clears it.
- [ ] **FAQ:** tap a question → it opens; tap another → the first closes.
- [ ] The sun/moon button switches light/dark. Both look right (readable text, no invisible buttons).
- [ ] Pinch-zoom works (the old file blocked it).

## 2. Sign in and chat

- [ ] **Open app** → Google sign-in → you come back to `/app`.
- [ ] First time: the onboarding shows (typing logo → name → age → loading).
- [ ] Type a message: the **keyboard doesn't cover** the message box, and the page doesn't jump around.
- [ ] The reply streams smoothly. While it streams you can scroll up to read, and it doesn't drag you back down.
- [ ] **Answer mode** button (bottom-left of the message box): tap it → four modes appear.
      Pick **Coding**, ask “Write a Python hello world” → the reply is code-first and the reply header
      shows a small **CODING** chip. Pick **Fast** → a much shorter answer. Pick **Thinking** again.
- [ ] The mode button stays inside the screen at 320–390px, and every mode row is easy to tap.
- [ ] **Attach** (paperclip) opens one menu with picture / file / create-a-picture. Each works.
- [ ] Ask for code (e.g. “Write a Python hello world”) → the code block is coloured → **Copy** → paste somewhere → it works.
- [ ] **Microphone** button → allow microphone → speak → your words appear in the box.
      _(iPhone: Safari supports this on recent iOS versions. If the button is missing, that browser doesn't support voice input.)_
- [ ] **Speaker** button (top-right) → Voice mode opens. **Quality → Natural** is selected.
- [ ] Pick **Girl voice** → **Hear this voice** → a clear, human-sounding voice speaks (not the old
      robotic browser voice). Pick **Boy voice** → it changes to a noticeably different male voice.
- [ ] **Quality → Device** → **Hear this voice** → the browser's own voice speaks. Switch back to
      Natural. Try **Speed**.
- [ ] Turn on **Read replies aloud** → ask a question → the answer is spoken after it finishes
      streaming (not word-by-word). Press **Stop reading** → it stops immediately.
- [ ] Tap the **speaker** under a finished reply → it replays instantly (the audio is cached). While
      it plays, tap the same button → it stops. Send a new message → the old speech stops.
- [ ] Turn on **Hands-free** → ask a question → after the answer, the mic opens by itself → speak the
      next question → it sends. Proxima must **not** be talking while the mic is open.
- [ ] Switch chats while a reply is being read → speech stops. Open an old chat → nothing replays.
- [ ] Turn on **airplane mode**, then replay a new reply → Natural fails gracefully: either the
      device voice continues the answer, or a clear message appears. Nothing hangs. Turn it off.
- [ ] If neither natural nor device voice can play, the Voice mode panel says so and typing still
      works.
- [ ] **Simplify** and **checklist** buttons under a finished reply send a sensible follow-up.
- [ ] **Attach** a small `.txt` or `.py` file → send → Proxima talks about its content.
- [ ] Try a file over 100 KB or an image → a friendly message explains why it's refused.
- [ ] **☰ menu** → the sidebar slides up from the bottom → drag its handle down to close → reopen and
      scroll the list (it must scroll, even though the sheet can be dragged).
- [ ] Chats listed → open an older chat → **rename** it → **delete** another.
- [ ] **New chat** works. **Export** (top right) downloads Markdown/JSON.
- [ ] Turn on **airplane mode** → send → a clear “offline” message. Turn it off → **Try again** works.
- [ ] Close the browser, open the site again → you're still signed in and your chats are there.

## 3. Settings and other pages

- [ ] `/settings`: change name, theme and particles → **Save changes** → “Settings saved.”
- [ ] **Show thinking** is off by default (it also lives in the answer-mode menu). Turn it on in
      Thinking mode, send a message → a collapsed “Reasoning” block appears; turn it off and it
      disappears. It must never appear in a saved reply after a reload.
- [ ] **Download all (Markdown)** saves a file you can open.
- [ ] `/privacy` and `/terms` are easy to read and links work.
- [ ] Open a wrong address like `/hello` → the **404 “Lost in space”** page with working buttons.

## 4. Install as an app

- [ ] **Android (Chrome):** ⋮ menu → **Add to Home screen** / **Install app** → the black PROXIMA
      planet icon appears → opening it starts at the chat, full screen, without the browser bar.
- [ ] **iPhone (Safari):** Share button → **Add to Home Screen** → icon appears → opens full screen.
- [ ] In the installed app, the top (notch/status bar) and bottom (home bar) don't cover any buttons.
- [ ] Turn on airplane mode → open the installed app → **“You're offline”** page with **Try again**.

## 5. Phone settings that change the site

- [ ] **Larger text** (phone Settings → Display → Font size → bigger) → text grows and nothing overlaps.
- [ ] **Reduce motion** (iPhone: Settings → Accessibility → Motion → Reduce Motion;
      Android: Settings → Accessibility → Remove animations) → the site still works, without animations.
- [ ] **Screen reader** quick test (iPhone VoiceOver / Android TalkBack): swipe through the home page
      → buttons and links are read with sensible names.
- [ ] Rotate the phone to landscape → the layout still works.

## 6. Speed score (optional, on a computer)

Open **https://pagespeed.web.dev** → paste your address → **Analyze** → look at the **Mobile** tab.
Goals: **Performance 90+**, **LCP under 2.5 s**, **CLS under 0.1**, **INP under 200 ms**.
(Scores vary a little each run. Run it 2–3 times. The first run after a deploy can be slower.)
