
import { API_BASE_URL, getToken, extractErrorMessage } from "./auth";

export type TaskPriority = 1 | 2 | 3;

export type TaskRecurrence =
  | "daily"
  | "weekdays"
  | "weekly"
  | "monthly";

export type TaskView =
  | "today"
  | "upcoming"
  | "completed"
  | "all";

export interface TodoTask {
  id: number;
  title: string;
  notes: string | null;
  category: string | null;
  priority: TaskPriority;
  due_date: string | null;
  due_time: string | null;
  recurrence: TaskRecurrence | null;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskCreateInput {
  title: string;
  notes?: string | null;
  category?: string | null;
  priority?: TaskPriority;
  due_date?: string | null;
  due_time?: string | null;
  recurrence?: TaskRecurrence | null;
}

export type TaskUpdateInput = Partial<TaskCreateInput>;

async function todoRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();

  if (!token) {
    throw new Error("Your session has expired. Please log in again.");
  }

  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}/agents/todo${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      "Could not reach the backend. Make sure the Woicely API is running.",
    );
  }

  let body: unknown = null;

  try {
    body = await response.json();
  } catch {
    // Some responses may not contain JSON.
  }

  if (!response.ok) {
    throw new Error(
      extractErrorMessage(body, `Request failed (${response.status}).`),
    );
  }

  return body as T;
}

export function getLocalDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function getTasks(
  view: TaskView = "today",
): Promise<TodoTask[]> {
  const today = getLocalDate();

  return todoRequest<TodoTask[]>(
    `/tasks?view=${view}&today=${today}`,
    { method: "GET" },
  );
}

export function createTask(
  input: TaskCreateInput,
): Promise<TodoTask> {
  return todoRequest<TodoTask>("/tasks", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateTask(
  taskId: number,
  input: TaskUpdateInput,
): Promise<TodoTask> {
  return todoRequest<TodoTask>(`/tasks/${taskId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function completeTask(taskId: number): Promise<TodoTask> {
  return todoRequest<TodoTask>(`/tasks/${taskId}/complete`, {
    method: "POST",
  });
}

export function uncompleteTask(taskId: number): Promise<TodoTask> {
  return todoRequest<TodoTask>(`/tasks/${taskId}/uncomplete`, {
    method: "POST",
  });
}

export function deleteTask(taskId: number): Promise<TodoTask> {
  return todoRequest<TodoTask>(`/tasks/${taskId}`, {
    method: "DELETE",
  });
}

export function restoreTask(taskId: number): Promise<TodoTask> {
  return todoRequest<TodoTask>(`/tasks/${taskId}/restore`, {
    method: "POST",
  });
}
