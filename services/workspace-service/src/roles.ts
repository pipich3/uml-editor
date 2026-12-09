import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "@uml/shared";

export const DIAGRAM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function parseRole(value: string | null | undefined): UserRole {
  return value === "editor" ? "editor" : "viewer";
}

export function requireEditor(req: Request, res: Response, next: NextFunction): void {
  if (parseRole(req.header("x-user-role")) !== "editor") {
    res.status(403).json({ error: "Editor role required (X-User-Role: editor)" });
    return;
  }
  next();
}
