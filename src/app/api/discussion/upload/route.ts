import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_FILES_PER_UPLOAD = 5;

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

const normalizeFilename = (filename: string): string => {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "file";
};

const inferExtension = (file: File): string => {
  const fromMime = EXTENSION_BY_MIME[file.type];
  if (fromMime) {
    return fromMime;
  }

  const fromName = file.name.split(".").pop();
  if (fromName && /^[a-zA-Z0-9]+$/.test(fromName)) {
    return fromName.toLowerCase();
  }

  return "bin";
};

export const POST = async (request: Request) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: "Invalid upload payload." }, { status: 400 });
  }

  const files = form
    .getAll("files")
    .filter((value): value is File => value instanceof File)
    .slice(0, MAX_FILES_PER_UPLOAD);

  if (files.length === 0) {
    return NextResponse.json({ error: "No files uploaded." }, { status: 400 });
  }

  const uploadsDirectory = path.join(process.cwd(), "public", "uploads", "discussion");
  await mkdir(uploadsDirectory, { recursive: true });

  const uploaded = [] as Array<{
    name: string;
    url: string;
    mimeType: string;
    size: number;
  }>;

  for (const file of files) {
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: `File type not allowed: ${file.type || "unknown"}` },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: `File ${file.name} exceeds 10MB limit.` },
        { status: 400 }
      );
    }

    const extension = inferExtension(file);
    const safeBaseName = normalizeFilename(file.name.replace(/\.[^/.]+$/, ""));
    const uniqueName = `${Date.now()}-${randomUUID()}-${safeBaseName}.${extension}`;

    const destinationPath = path.join(uploadsDirectory, uniqueName);
    const arrayBuffer = await file.arrayBuffer();
    await writeFile(destinationPath, Buffer.from(arrayBuffer));

    uploaded.push({
      name: file.name,
      url: `/uploads/discussion/${uniqueName}`,
      mimeType: file.type,
      size: file.size,
    });
  }

  return NextResponse.json({ files: uploaded }, { status: 201 });
};
