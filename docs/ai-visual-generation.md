# AI visual generation

Infinity Video Generator uses the public AI Horde image-generation API for its no-cost community visual adapter.

## Provider and cost boundary

- API base: `https://aihorde.net/api/v2`
- Anonymous API key: `0000000000`
- Anonymous image requests do not require an account, paid credits, a card, or a user-supplied secret.
- Anonymous requests have the lowest queue priority and can be restricted during high load. A request can wait or fail if no compatible volunteer worker is available.
- The provider is community-powered by volunteer GPUs. Prompts and image requests are sent to that external service; do not submit private or sensitive material.
- The application does not purchase kudos, top up an account, or fall back to a paid provider.

Official project and integration documentation:
- https://github.com/Haidra-Org/AI-Horde
- https://github.com/Haidra-Org/AI-Horde/blob/main/README_integration.md
- https://aihorde.net/api

## Request lifecycle

1. Submit a scene prompt to `POST /generate/async`.
2. Poll `GET /generate/check/{request_id}` until completion or fault.
3. Retrieve the image from `GET /generate/status/{request_id}`.
4. Load the returned image into the matching scene slot in the browser renderer.

The application uses conservative image dimensions and a small step count to reduce volunteer compute demand. Scene images are kept in browser memory for the current editing session; they are not uploaded to the GitHub repository.

## Important media distinction

AI Horde creates still images. Infinity Video Generator applies canvas movement to those images during rendering, but that does not turn them into AI-generated video footage. Actual generated moving scenes require a separate video-generation provider and are not part of this adapter.
