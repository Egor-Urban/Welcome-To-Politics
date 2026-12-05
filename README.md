<div align="center">
  <img src="assets/logo.svg" alt="Welcome To Politics" width="180" />
  <h1>Welcome To Politics</h1>
  <p>Developer: Egor Urban | Version: 1.4.3</p>
</div>

A web service for taking the Political Compass quiz solo or in shared rooms.

## Features

- **Solo Quiz** - take the test and view your coordinates on the political compass on the home page (you can retake or delete your result).
- **Rooms** - create a named room and invite participants via code, link, or QR code (including scanning a QR code with a camera).
- **Group Statistics** - display all room participants on a single compass, quadrant distribution, and average scores for additional axes (protest potential, attitude toward authorities).
- **Import Result** - transfer an existing solo result into a room without retaking the quiz.
- **Room Management** - the room owner can reset a participant's result, remove or block participants, and delete the entire room.

## Privacy

- The service works without registration, logins, email addresses, phone numbers, or any personal data.
- An anonymous session identifier stored in a technical cookie (`wtp_session`) is used for rooms and saving solo results.
- Unfinished quiz progress is temporarily saved in the browser's `localStorage`.
- Only anonymized axis coordinates, the number of answered questions, and the participant's sequential number in the room (for example, `Participant #1`) are stored in the database.
- The IP address is used only in memory for spam and brute-force protection (rate limiting) and is not written to the database.
- The owner can delete a room at any time, and a user can delete their solo result on the home page.

The full privacy policy is available at `/terms/privacy-policy` ([assets/terms.html](assets/terms.html)).

## Run

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 main.py
```

By default, the server starts on `0.0.0.0:8081` (can be overridden with the `HOST`, `PORT`, and `RELOAD` environment variables).
