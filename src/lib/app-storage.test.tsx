// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("./db/idb", () => ({
  idbStore: vi.fn(async () => {
    throw new Error("IndexedDB is unavailable");
  }),
}));

import { AppProvider, useApp } from "./app";

function StorageStatus() {
  const { repo, ready, dataError } = useApp();
  return <div>{ready ? `${repo ? "repository ready" : "no repository"}: ${dataError}` : "loading"}</div>;
}

describe("storage startup", () => {
  it("reports an IndexedDB failure instead of switching to temporary memory", async () => {
    render(<AppProvider><StorageStatus /></AppProvider>);
    expect(await screen.findByText("no repository: IndexedDB is unavailable")).toBeTruthy();
  });
});
