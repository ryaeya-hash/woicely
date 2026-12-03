import assert from "node:assert/strict";
import test from "node:test";
import {
  extractShortChecklistItems,
  parseTodoVoiceCommand,
} from "../src/lib/todoVoiceParser.ts";

test("visual generation is an action, never a task", () => {
  assert.deepEqual(parseTodoVoiceCommand("generate pink dots"), {
    type: "notepad_style",
    prompt: "generate pink dots",
  });
});

test("natural list activation starts the list session", () => {
  assert.deepEqual(parseTodoVoiceCommand("Hey Woicely, start my list"), {
    type: "start_list",
  });
});

test("multiple dictated tasks preserve dates and recurrence metadata", () => {
  const items = extractShortChecklistItems(
    "I need to buy groceries, call the doctor tomorrow, water my plants every morning, and pay my electricity bill on Friday.",
  );
  assert.equal(items.length, 4);
  assert.equal(items[0].title, "Buy groceries");
  assert.equal(items[0].category, "Shopping");
  assert.equal(items[1].title, "Call the doctor");
  assert.ok(items[1].dueDate);
  assert.equal(items[1].category, "Health");
  assert.equal(items[2].title, "Water my plants");
  assert.equal(items[2].recurrence, "daily");
  assert.equal(items[3].title, "Pay my electricity bill");
  assert.ok(items[3].dueDate);
  assert.equal(items[3].category, "Finance");
});

test("task completion and deletion are actions", () => {
  assert.deepEqual(parseTodoVoiceCommand("Mark groceries as completed"), {
    type: "complete",
    query: "groceries",
  });
  assert.deepEqual(parseTodoVoiceCommand("Remove the doctor appointment"), {
    type: "delete",
    query: "the doctor appointment",
  });
});

test("theme changes are routed to notepad customization", () => {
  assert.deepEqual(parseTodoVoiceCommand("Change my theme to Burgundy Elegance"), {
    type: "notepad_style",
    prompt: "Change my theme to Burgundy Elegance",
  });
});

test("list session exit and daily summaries are recognized", () => {
  assert.deepEqual(parseTodoVoiceCommand("I'm done adding tasks"), {
    type: "stop_listening",
  });
  assert.deepEqual(parseTodoVoiceCommand("What do I have left today?"), {
    type: "read_summary",
    scope: "today",
  });
  assert.deepEqual(parseTodoVoiceCommand("I forgot what I was supposed to do today"), {
    type: "read_summary",
    scope: "today",
  });
  assert.deepEqual(parseTodoVoiceCommand("What's next?"), {
    type: "read_summary",
    scope: "next",
  });
});

test("an incomplete add request asks for the task instead of saving a placeholder", () => {
  assert.deepEqual(parseTodoVoiceCommand("Add a task for tomorrow"), {
    type: "chat",
    reply: "Sure! What would you like the task to be?",
  });
});
