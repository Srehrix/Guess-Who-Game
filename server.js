
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');

const names = [
    'Shah Rukh Khan',
    'Salman Khan',
    'Aamir Khan',
    'Ranveer Singh',
    'Deepika Padukone',
    'Alia Bhatt',
    'Amitabh Bachchan',
    'Rajpal Yadav',
    'Johnny Lever',
    'Rakhi Sawant',
    'MS Dhoni',
    'Virat Kohli',
    'Rohit Sharma',
    'Sachin Tendulkar',
    'Hardik Pandya',
    'Smriti Mandhana',
    'Kapil Sharma',
    'Sunil Grover',
    'Zakir Khan',
    'CarryMinati',
    'Bhuvan Bam',
    'Ashish Chanchlani',
    'Samay Raina',
    'Tanmay Bhat',
    'Neeraj Chopra',
    'Mary Kom',
    'Sania Mirza',
    'Badshah',
    'Yo Yo Honey Singh',
    'AR Rahman',
    'Narendra Modi',
    'Rahul Gandhi',
    'Arvind Kejriwal',
    'Pankaj Tripathi',
    'Allu Arjun',
    'Rajinikanth',
    'Diljit Dosanjh',
    'Kangana Ranaut',
    'Anupam Kher',
    'Nana Patekar',
    'Uorfi Javed',
    'Dhinchak Pooja',
    'Suresh Raina',
    'PV Sindhu',
    'Vijay',
    'Prabhas',
    'Samantha Ruth Prabhu',
    'Kartik Aaryan',
    'Paresh Rawal',
    'Jethalal actor Dilip Joshi'
];

const rooms = new Map();

const token = () =>
    crypto.randomBytes(24).toString('hex');

const fail = (msg) => {
    throw Error(msg);
};

// Assign unique identities to every player
function round(r) {
    r.turn++;
    r.questions = 0;
    r.phase = 'play';

    if (r.turn % r.players.length === 0) {
        let pool = [...new Set(names)].filter(
            n => !r.used.includes(n)
        );

        if (pool.length < r.players.length) {
            r.used = [];
            pool = [...new Set(names)];
        }

        for (const p of r.players) {
            p.identity = pool.splice(
                crypto.randomInt(pool.length), 1
            )[0];

            r.used.push(p.identity);
        }
    }

    r.answer =
        r.players[r.turn % r.players.length].identity;
}

// Return player-specific game data
function view(r, p) {
    return {
        code: r.code,
        me: p.id,
        host: r.host,

        players: r.players.map(x => ({
            id: x.id,
            name: x.name,
            score: x.score,

            identity:
                x.id !== p.id ||
                r.phase === 'end' ||
                (
                    r.phase === 'result' &&
                    x.id ===
                    r.players[r.turn % r.players.length].id
                )
                    ? x.identity || null
                    : null
        })),

        turn: r.turn,
        total: r.total,
        phase: r.phase,
        questions: r.questions,

        guesser: r.turn >= 0
            ? r.players[r.turn % r.players.length].id
            : null,

        answer:
            r.phase === 'result' ||
            r.phase === 'end' ||
            (
                r.phase === 'play' &&
                r.players[r.turn % r.players.length].id !== p.id
            )
                ? r.answer
                : null
    };
}

function action(b) {
    let r = rooms.get(
        String(b.code || '').toUpperCase()
    );

    let p;
    let a = b.action;

    // Create room
    if (a === 'create') {
        let code;

        do {
            code = crypto.randomBytes(4)
                .toString('hex')
                .toUpperCase();
        } while (rooms.has(code));

        r = {
            code,
            players: [],
            turn: -1,
            total: [4, 8, 12].includes(b.total)
                ? b.total
                : 4,
            phase: 'lobby',
            questions: 0,
            used: [],
            touched: Date.now()
        };

        rooms.set(code, r);
    }

    if (!r) fail('Room not found');

    r.touched = Date.now();

    // Join room
    if (a === 'create' || a === 'join') {
        if (
            r.phase !== 'lobby' ||
            r.players.length >= 10
        ) {
            fail('Room is full or has started');
        }

        let name = String(b.name || '')
            .trim()
            .slice(0, 30);

        if (!name) fail('Enter your name');

        if (
            r.players.some(
                x => x.name.toLowerCase() ===
                     name.toLowerCase()
            )
        ) {
            fail('Choose another name');
        }

        p = {
            id: crypto.randomUUID(),
            secret: token(),
            name,
            score: 0
        };

        r.players.push(p);

        if (a === 'create') {
            r.host = p.id;
        }

        return {
            ...view(r, p),
            token: p.secret
        };
    }

    // Authenticate player
    p = r.players.find(
        x => x.secret === b.token
    );

    if (!p) fail('Invalid player session');

    // Host controls
    if (a !== 'state') {
        if (p.id !== r.host) {
            fail('Only the host can control rounds');
        }

        if (
            a === 'start' &&
            r.phase === 'lobby' &&
            r.players.length >= 2 &&
            r.players.length <= 10
        ) {
            r.total =
                r.total / 4 * r.players.length;

            round(r);

        } else if (
            a === 'question' &&
            r.phase === 'play' &&
            r.questions < 10
        ) {
            r.questions++;

        } else if (
            (a === 'correct' || a === 'miss') &&
            r.phase === 'play'
        ) {
            if (a === 'correct') {
                r.players[
                    r.turn % r.players.length
                ].score += 2;
            }

            r.phase = 'result';

        } else if (
            a === 'next' &&
            r.phase === 'result'
        ) {
            if (r.turn + 1 >= r.total) {
                r.phase = 'end';
            } else {
                round(r);
            }

        } else {
            fail('Action not available');
        }
    }

    return view(r, p);
}

// HTTP server
const server = http.createServer(
    async (req, res) => {

        res.setHeader(
            'Cache-Control',
            'no-store'
        );

        if (
            req.method === 'GET' &&
            req.url.split('?')[0] === '/'
        ) {
            res.setHeader(
                'Content-Type',
                'text/html; charset=utf-8'
            );

            return res.end(
                fs.readFileSync(
                    __dirname + '/index.html'
                )
            );
        }

        if (
            req.method !== 'POST' ||
            req.url !== '/api'
        ) {
            res.statusCode = 404;
            return res.end('Not found');
        }

        res.setHeader(
            'Content-Type',
            'application/json'
        );

        try {
            let raw = '';

            for await (const chunk of req) {
                raw += chunk;

                if (raw.length > 8192) {
                    fail('Request too large');
                }
            }

            res.end(
                JSON.stringify(
                    action(JSON.parse(raw))
                )
            );

        } catch (e) {
            res.statusCode = 400;

            res.end(
                JSON.stringify({
                    error: e.message
                })
            );
        }
    }
);

// Remove inactive rooms after 3 hours
setInterval(() => {
    for (const [k, r] of rooms) {
        if (
            Date.now() - r.touched >
            3 * 3600000
        ) {
            rooms.delete(k);
        }
    }
}, 60000).unref();

const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Game running on port ${PORT}`);
});
