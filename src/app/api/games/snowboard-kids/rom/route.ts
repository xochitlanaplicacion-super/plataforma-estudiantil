import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const CANDIDATE_FILES = ['snowboardkids.us.z64', 'snowboardkids.us.n64', 'snowboardkids.us.zip'];
const DEFAULT_STORAGE_BUCKET = 'snowboard-kids-assets';
const DEFAULT_STORAGE_OBJECT = 'platform-rom/snowboardkids.us.n64';
const SIGNED_URL_TTL_SECONDS = 120;

function isLoopbackHost(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  const host = hostHeader.trim().toLowerCase();
  return (
    host === 'localhost' ||
    host.startsWith('localhost:') ||
    host === '127.0.0.1' ||
    host.startsWith('127.0.0.1:') ||
    host === '[::1]' ||
    host.startsWith('[::1]:')
  );
}

async function resolveRomFile(): Promise<string | null> {
  const configured = process.env.SBK_ROM_PATH?.trim();
  if (configured) {
    try {
      await fs.access(configured);
      return configured;
    } catch {
      return null;
    }
  }

  const romDir = path.join(process.cwd(), 'games', 'snowboard-kids-n64', 'rom');
  for (const name of CANDIDATE_FILES) {
    const candidate = path.join(romDir, name);
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Try next candidate extension
    }
  }
  return null;
}

function isLoopbackAddress(value: string | null): boolean {
  if (!value) return true;
  const trimmed = value.trim().toLowerCase();
  return trimmed === '127.0.0.1' || trimmed === '::1' || trimmed === '::ffff:127.0.0.1';
}

function isDirectLocalTestRequest(request: Request): boolean {
  // Block external reverse proxies (Cloudflare, nginx, Vercel) from using unauthenticated localhost bypass.
  const externalProxyHeaders = ['forwarded', 'cf-connecting-ip', 'x-real-ip', 'true-client-ip'];
  if (externalProxyHeaders.some((header) => request.headers.has(header))) {
    return false;
  }
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor !== null && !isLoopbackAddress(forwardedFor)) {
    return false;
  }
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (forwardedHost !== null && !isLoopbackHost(forwardedHost)) {
    return false;
  }
  try {
    const parsed = new URL(request.url);
    return isLoopbackHost(parsed.host) && isLoopbackHost(request.headers.get('host'));
  } catch {
    return false;
  }
}

async function isAuthorizedForSchoolRom(request: Request): Promise<boolean> {
  if (isDirectLocalTestRequest(request)) {
    return true;
  }
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return Boolean(user);
  } catch {
    return false;
  }
}

async function resolveRemoteRomSignedUrl(): Promise<string | null> {
  const directUrl = process.env.SBK_ROM_URL?.trim();
  if (directUrl) {
    return directUrl;
  }

  try {
    const admin = createSupabaseAdminClient();
    const bucket = process.env.SBK_ROM_STORAGE_BUCKET?.trim() || DEFAULT_STORAGE_BUCKET;
    const objectPath = process.env.SBK_ROM_STORAGE_OBJECT?.trim() || DEFAULT_STORAGE_OBJECT;
    const { data, error } = await admin.storage
      .from(bucket)
      .createSignedUrl(objectPath, SIGNED_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) {
      return null;
    }
    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  if (!(await isAuthorizedForSchoolRom(request))) {
    return NextResponse.json(
      { error: 'Inicia sesión en la plataforma escolar para cargar Snowboard Kids.' },
      { status: 401 },
    );
  }

  const romPath = await resolveRomFile();
  if (romPath) {
    const data = await fs.readFile(romPath);
    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(data.byteLength),
        'Cache-Control': 'private, max-age=86400',
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    });
  }

  const signedUrl = await resolveRemoteRomSignedUrl();
  if (signedUrl) {
    return NextResponse.json(
      { url: signedUrl },
      {
        status: 200,
        headers: {
          'Cache-Control': 'private, no-store',
          'Cross-Origin-Resource-Policy': 'same-origin',
        },
      },
    );
  }

  return NextResponse.json({ error: 'ROM de Snowboard Kids no configurada en el servidor.' }, { status: 404 });
}
