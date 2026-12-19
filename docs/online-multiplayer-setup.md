# A2Z Entertainment — Online Multiplayer Setup

## Current implementation
- Chess Arena has Firebase-backed room creation and joining.
- A host creates a 6-digit room code; the second player joins from another device.
- Chess position, turn and captures synchronize live through Firestore.
- The room assigns White to the host and Black to the guest.
- Online undo is disabled; the host can restart the match.
- Rise of Empires is still local-only. It needs an authoritative host/client command-and-state-sync layer before it can be safely played across two devices.

## One-time Firebase setup required
1. Open Firebase Console for project `physicsvault-80a10`.
2. In Authentication → Sign-in method, confirm Anonymous sign-in is enabled (the teacher dashboard already uses anonymous Firebase authentication).
3. Open Firestore Database → Rules.
4. Merge the `game_rooms` match block from `multiplayer-firestore-rules.txt` into the existing rules under `service cloud.firestore { match /databases/{database}/documents { ... } }`.
5. Publish the merged rules. Do not replace existing library/question/teacher rules with the snippet.

## How to play
1. Open the Chess Arena page on both mobiles.
2. Player 1 taps Create Room and shares the six-digit code.
3. Player 2 enters the code and taps Join Room.
4. White and Black can then move from their own phones.

## Security and limitations
- Rooms are separate from Central, Group and Private Library collections.
- Only the two authenticated room participants can read/update an active room; room listing is disabled.
- This is a casual game-room permission model, not a tournament anti-cheat system. For ranked play, move validation should be moved to a trusted backend.
- Firestore rules must be merged and published in Firebase Console; this repository does not currently contain the live Firestore rules or Firebase deployment credentials.
