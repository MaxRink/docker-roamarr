import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Keep database files, attachments, and generated secrets unreadable by other
// users on a shared host. The process umask covers files created after this
// point; the walk covers files left behind by an older umask.
process.umask(0o077);

function tightenPrivateTree(dir) {
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		const child = join(dir, entry.name);
		try {
			if (entry.isDirectory()) {
				chmodSync(child, 0o700);
				tightenPrivateTree(child);
			} else if (entry.isFile()) {
				chmodSync(child, 0o600);
			}
		} catch {
			// A file disappearing during boot must not stop startup.
		}
	}
	try {
		if (statSync(dir).isDirectory()) chmodSync(dir, 0o700);
	} catch {
		// The data volume is created later on a brand-new container.
	}
}

tightenPrivateTree('/data');

const dataDir = '/run/roamarr-secrets';
const path = `${dataDir}/credentials.json`;
mkdirSync(dataDir, { recursive: true });
const stored = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};

const values = {
	ROAMARR_SECRET: process.env.ROAMARR_SECRET || stored.ROAMARR_SECRET || randomBytes(32).toString('base64'),
	DATABASE_USER: process.env.DATABASE_USER || stored.DATABASE_USER || `roamarr_${randomBytes(6).toString('hex')}`,
	DATABASE_PASS: process.env.DATABASE_PASS || stored.DATABASE_PASS || randomBytes(32).toString('base64url')
};

const temporary = `${path}.tmp`;
writeFileSync(temporary, JSON.stringify(values), { mode: 0o600 });
chmodSync(temporary, 0o600);
renameSync(temporary, path);
Object.assign(process.env, values);
console.log('Roamarr secrets ready from persistent secret storage.');
await import('./build/index.js');
