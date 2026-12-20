# MarketTwin

**The problem:** Event layouts are often planned on flat maps that don't show how people will move. Bottlenecks and long queues may only appear once the crowd has arrived, when they are hardest to fix.

**The build:** MarketTwin lets organisers design a venue in 3D, fill it with simulated visitors, and improve the layout before opening day. Teams can work in a shared park with roles and live chat, and a game mode makes planning fun. It uses a SvelteKit and Three.js frontend, a C++ crowd engine, a Rust multiplayer server, and Flask with MongoDB for accounts.

**Where AWS fits:** MarketTwin is hosted on an ARM-based Amazon EC2 server. Docker Compose runs the crowd engine, multiplayer server, login service and web server together. Each multiplayer session gets its own crowd engine on EC2, so the crowd simulation runs in the cloud and users only need a browser. As demand grows, we can move to a larger instance.
