import { betterAuth } from "better-auth";
import { db, hasUser } from "./db.ts";
import * as fs from "@std/fs";
import { randomBytes } from "node:crypto";
import { Buffer } from "node:buffer";
import { devOriginList } from "./util.ts";
import { createAuthMiddleware } from "better-auth/api";
import * as path from "@std/path";
import { dataDir } from "./util.ts";
import { Context } from "@hono/hono";

const configJSONPath = path.join(dataDir, "config.json");

export const auth = betterAuth({
    database: db,
    secret: await getSecretKey(),
    // Hono take care of this
    trustedOrigins: ["*"],
    emailAndPassword: {
        enabled: true,
        disableSignUp: isDisableSignUp(),
    },
    hooks: {
        after: createAuthMiddleware(async (ctx) => {
            if (ctx.path.startsWith("/sign-up")) {
                const newSession = ctx.context.newSession;
                if (newSession) {
                    console.log("First user created: " + newSession.user.email);
                    console.log("Disable sign up after first user created");
                    disableSignUp();
                }
            }
        }),
    },
});

async function getSecretKey() {
    // Read AUTH_SECRET
    let secret = Deno.env.get("AUTH_SECRET");

    if (secret) {
        return secret;
    }

    // Read config.json
    if (await fs.exists(configJSONPath)) {
        const configText = await Deno.readTextFile(configJSONPath);
        const config = JSON.parse(configText);
        if (config.authSecret) {
            return config.authSecret;
        }
    }

    // Generate a random secret
    secret = await generateRandomSecret();

    // Save to config.json
    let config = {
        authSecret: secret,
    };
    await Deno.writeTextFile(configJSONPath, JSON.stringify(config, null, 4));

    return secret;
}

// 本地单机模式：不设账号、不设登录，所有请求都视为同一个本地用户。
// 这样打包成桌面应用后，导入乐谱即可直接使用。
const LOCAL_USER = {
    session: {
        id: "local-session",
        userId: "local",
        token: "local",
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    },
    user: {
        id: "local",
        email: "local@mytabs.local",
        name: "Local User",
        emailVerified: true,
        createdAt: new Date("2026-01-01T00:00:00Z"),
        updatedAt: new Date("2026-01-01T00:00:00Z"),
    },
};

export function localSession() {
    return LOCAL_USER;
}

export function isFinishSetup() {
    return true;
}

export function isDisableSignUp() {
    return true;
}

export function disableSignUp() {
    auth.options.emailAndPassword.disableSignUp = true;
}

export async function checkLogin(_c: Context) {
    return LOCAL_USER;
}

export async function isLoggedIn(_c: Context) {
    return true;
}

/**
 * 单机模式下始终返回本地用户，不再抛 "Not logged in"
 */
export async function getCurrentSession(_c: Context) {
    return LOCAL_USER;
}

async function generateRandomSecret() {
    return Buffer.from(randomBytes(54)).toString("hex");
}
