# The room is the interface

When a person leaves a running task to check another one, they need to find their way back and know what changed. The studio gives each action a location and lets people explore without sending a request. A reader who prefers a list can go straight to [Activity](http://127.0.0.1:5173/#activity) or [Threads](http://127.0.0.1:5173/#threads).

## How the room works

| Place | What to try | What should stay true |
| --- | --- | --- |
| Desk | Tap a teammate or their laptop while they walk. | Both open the same person. In the T3 monitor, a thread leaving its seat closes the detail view. |
| Worktable | Tap the miniature to run a local scene. Choose a different title on the rug. | Playback uses the space above the window. The table and desks stay put. Completed miniatures move to the windowsill. |
| Radio | Call a teammate or address an idea to “Flow,” in Talk. | An explicitly addressed Flow draft stays out of the conversation and simulator queue. The projector waits for a separate action before contacting a writer. |
| Star | Tap **Views**, or slide from the star and return to it. | A preview shows counts, the source of the data and any interruption. It never opens the destination, marks a reply read or pauses a scene. Release over the destination to visit it. |
| Projector | Type a messy idea, sweep the filmstrip and change the frame. | A small set of English cues drives an illustration on this device. Unknown subjects get a neutral sketch. For supported ideas the wall shows a small print. The shutter offers an animated title for unfamiliar subjects. |

## What happens while the writer works

1. The app holds the original words, style and aspect ratio together. An explicit writing or filming action starts the request. The guide uses local rules. A connected writer receives one brief and an instruction for this task.
2. Qwen can return a camera direction before the full prompt. The diagram can show an angle, lens movement and subject position. Ambiguous directions stay in text. If the ending fails, a complete direction can still be combined with the on-device guide.
3. Minimize to see a writing page, camera or sealed envelope on the table. An interrupted request gets a warning. These represent real request states. There is no estimated completion percentage. A project already using the table keeps it. A T3 character always represents its T3 observation. The small projector by the title gives another way back.
4. Try **See framing**. For a supported direction, slide the subject to preview its position. Releasing changes only the recognized camera sentence. **Reset** puts the original sentence back without undoing edits elsewhere. Altering that sentence by hand retires its diagram. A video with a completed render is read-only.
5. **Make film** hands the brief to the writer and then the illustrator. The room uses the real projector location, even when moved. A separate projectionist visits a live T3 office. A local job shows a strip sampled from the frames as they are encoded. An external provider shows elapsed time because it offers no such frames.
6. Pressing the picture toggles play. Dragging or pressing the arrow keys pauses and seeks. A minimized job keeps its request, and replay reuses the last take. Reduced motion waits for explicit play.
7. A Gemini API render has its own billing confirmation. **Export prompt** is optional and keeps the consumer Flow handoff separate.

The app keeps a draft in memory until reload. Project names in the collection come from a fixed set. No user prompt, camera note or credential is saved with them.

## Design references and tradeoffs

- [Direct manipulation](https://www.cs.umd.edu/users/ben/papers/Shneiderman1983Direct.pdf) and [Apple’s fluid interfaces session](https://developer.apple.com/videos/play/wwdc2018/803/) informed the projector opening from its actual slot and the immediate response of the viewfinder. The ink is editable, and a camera change is reversible.
- [Nielsen Norman Group’s study](https://www.nngroup.com/articles/hamburger-menus/) observed 179 people on six websites. On phones, participants used hidden navigation in 57% of cases and combined navigation in 86%. The study measured website navigation use. Discoverability in this studio still needs direct testing. Desks, the labeled radio, equipment and the labeled star stay visible.
- [WCAG 2.2 guidance on dragging](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) informed the tap alternatives for each slide. In Views, the arrow keys, Home and End preview a destination. Enter or Space opens it and Escape cancels. Reduced motion retains labels, progress and the completed work.
- [Microsoft’s guidance on correction](https://www.microsoft.com/en-us/haxtoolkit/guideline/support-efficient-correction/) informed the local framing edit and reset. [Apple’s progress guidance](https://developer.apple.com/design/human-interface-guidelines/progress-indicators) informed the visible stages and the choice to stop or leave.

## Verify on a phone

Run `pnpm studio` for the local demo. Use the [workspace writer](../README.md#direct-the-shot) for the streaming path. With one thumb, open a desk while its owner is moving, preview a second view and abandon the gesture, and resume a draft from a different view. Rotate with the keyboard open. Try the smallest viewport with large text, VoiceOver and Reduce Motion. The important checks are whether a new person finds the star and radio, knows who is writing and can predict which action will spend credits.

[Navigation and gesture tests](../e2e/instruments.spec.ts), [draft routing tests](../e2e/projector.spec.ts) and [a streamed writer fixture](../e2e/direction.spec.ts) cover browser behavior. Automated browser checks cannot establish whether a person discovers an interaction unaided or how hardware dictation and the real iOS keyboard behave.
