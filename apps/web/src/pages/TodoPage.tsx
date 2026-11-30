
import { useAuth } from "../context/AuthContext";
import { useEffect, useState } from "react";
import { useTodoVoice } from "../hooks/useTodoVoice";
import { Link } from "react-router-dom";
import "./TodoPage.css";

import {
  getTasks,
  createTask,
  completeTask,
  uncompleteTask,
  getLocalDate,
  type TodoTask,
} from "../lib/todo";

type PlannerTheme = "default" | "pastel" | "burgundy" | "blue" | "grunge";
type View = "today" | "upcoming" | "completed" | "all";

const themes: { id: PlannerTheme; name: string; description: string }[] = [
  { id: "default", name: "Default Woicely", description: "Clean and minimal" },
  { id: "pastel", name: "Pastel Journal", description: "A soft paper planner" },
  { id: "burgundy", name: "Burgundy Elegance", description: "A refined daily journal" },
  { id: "blue", name: "Blue Vintage", description: "A vintage scrapbook" },
  { id: "grunge", name: "Midnight Grunge", description: "Monochrome collage" },
];

const views: { id: View; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
  { id: "all", label: "All tasks" },
];

function getPriorityLabel(priority: number): string {
  if (priority === 1) return "High";
  if (priority === 3) return "Low";
  return "Medium";
}

export function TodoPage() {
  const { user } = useAuth();

  const [theme, setTheme] = useState<PlannerTheme>(() => {
    try {
      const saved = localStorage.getItem("woicely_todo_theme");
      if (saved && themes.some((item) => item.id === saved)) {
        return saved as PlannerTheme;
      }
    } catch {
      // Use default if local storage is unavailable.
    }
    return "default";
  });

  const [view, setView] = useState<View>("today");
  const [tasks, setTasks] = useState<TodoTask[]>([]);
  const [newTask, setNewTask] = useState("");
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [showNextStep, setShowNextStep] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [busyTaskIds, setBusyTaskIds] = useState<number[]>([]);
  const [error, setError] = useState("");

  // Voice assistant.
  const todoVoice = useTodoVoice(
    (createdTasks) => {
      setTasks((previous) => [...previous, ...createdTasks]);
    },
    user?.name || "there",
  );

  // Load tasks from backend.
  useEffect(() => {
    let active = true;

    async function loadTasks() {
      setIsLoading(true);
      setError("");

      try {
        const result = await getTasks("all");

        if (active) {
          setTasks(result);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load your tasks.",
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadTasks();

    return () => {
      active = false;
    };
  }, []);

  function changeTheme(nextTheme: PlannerTheme) {
    setTheme(nextTheme);
    setThemeMenuOpen(false);

    try {
      localStorage.setItem("woicely_todo_theme", nextTheme);
    } catch {
      // Theme remains active for this session.
    }
  }

  async function addTask() {
    const title = newTask.trim();

    if (!title || isAdding) return;

    setIsAdding(true);
    setError("");

    try {
      const createdTask = await createTask({
        title,
        category: "Personal",
        priority: 2,
      });

      setTasks((previous) => [...previous, createdTask]);
      setNewTask("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not add your task.",
      );
    } finally {
      setIsAdding(false);
    }
  }

  async function toggleTask(task: TodoTask) {
    if (busyTaskIds.includes(task.id)) return;

    setBusyTaskIds((previous) => [...previous, task.id]);
    setError("");

    try {
      const updatedTask = task.completed
        ? await uncompleteTask(task.id)
        : await completeTask(task.id);

      setTasks((previous) =>
        previous.map((item) =>
          item.id === task.id ? updatedTask : item,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update this task.",
      );
    } finally {
      setBusyTaskIds((previous) =>
        previous.filter((id) => id !== task.id),
      );
    }
  }

  function retryLoading() {
    setIsLoading(true);
    setError("");

    getTasks("all")
      .then((result) => {
        setTasks(result);
      })
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : "Could not load your tasks.",
        );
      })
      .finally(() => {
        setIsLoading(false);
      });
  }

  const today = getLocalDate();

  const visibleTasks = tasks.filter((task) => {
    if (view === "completed") {
      return task.completed;
    }

    if (view === "today") {
      return !task.completed && (!task.due_date || task.due_date <= today);
    }

    if (view === "upcoming") {
      return (
        !task.completed &&
        task.due_date !== null &&
        task.due_date > today
      );
    }

    return true;
  });

  const completedCount = tasks.filter((task) => task.completed).length;
  const pendingCount = tasks.filter((task) => !task.completed).length;

  const highPriorityCount = tasks.filter(
    (task) => task.priority === 1 && !task.completed,
  ).length;

  // Find the next pending task using due date, time and priority.
  const nextTask =
    tasks
      .filter((task) => !task.completed)
      .sort((a, b) => {
        const dateA = a.due_date || today;
        const dateB = b.due_date || today;

        if (dateA !== dateB) {
          return dateA.localeCompare(dateB);
        }

        const timeA = a.due_time || "23:59";
        const timeB = b.due_time || "23:59";

        if (timeA !== timeB) {
          return timeA.localeCompare(timeB);
        }

        return a.priority - b.priority;
      })[0] ?? null;

  const activeTheme = themes.find((item) => item.id === theme)!;

  return (
    <div className={`todo-planner theme-${theme}`}>
      <div className="todo-decoration" aria-hidden="true">
        <span className="todo-deco-star">✳</span>
        <span className="todo-deco-spark">✦</span>
      </div>

      <header className="todo-header">
        <div className="todo-brand">
          <div className="todo-brand-icon" aria-hidden="true">
            <span>✳</span>
          </div>
          <div>
            <Link to="/app" className="todo-back-link">
              ← Back to Woicely
            </Link>
            <span className="todo-eyebrow">WOICELY · PERSONAL PLANNER</span>
            <h1>My List</h1>
          </div>
        </div>

        <div className="todo-theme-control">
          <button
            type="button"
            className="todo-theme-button"
            aria-expanded={themeMenuOpen}
            onClick={() => setThemeMenuOpen((open) => !open)}
          >
            <span className="todo-theme-dot" />
            <span>{activeTheme.name}</span>
            <span aria-hidden="true">⌄</span>
          </button>

          {themeMenuOpen && (
            <div className="todo-theme-menu">
              <p className="todo-menu-heading">YOUR PLANNER STYLE</p>

              {themes.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`todo-theme-option ${theme === item.id ? "selected" : ""}`}
                  onClick={() => changeTheme(item.id)}
                >
                  <span className={`todo-theme-preview preview-${item.id}`} />

                  <span className="todo-theme-option-text">
                    <strong>{item.name}</strong>
                    <small>{item.description}</small>
                  </span>

                  {theme === item.id && (
                    <span className="todo-theme-check">✓</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <main className="todo-main">
        <section className="todo-welcome">
          <div className="todo-welcome-copy">
            <span className="todo-date-label">YOUR SPACE TO RESET</span>
            <h2>
              A little progress,
              <br />
              <em>a lot of peace.</em>
            </h2>
            <p>Keep track of the little things. One step at a time.</p>
          </div>

          <div className="todo-welcome-illustration" aria-hidden="true">
            <div className="todo-illustration-paper">
              <span>✧</span>
              <div className="todo-illustration-lines" />
              <div className="todo-illustration-lines" />
              <div className="todo-illustration-lines short" />
              <span className="todo-illustration-flower">✿</span>
            </div>
          </div>
        </section>

        <section className="todo-stats">
          <article className="todo-stat-card">
            <span className="todo-stat-icon">☼</span>
            <div>
              <span className="todo-stat-label">TO DO</span>
              <strong>{pendingCount}</strong>
              <small>still on your list</small>
            </div>
          </article>

          <article className="todo-stat-card">
            <span className="todo-stat-icon">✓</span>
            <div>
              <span className="todo-stat-label">COMPLETED</span>
              <strong>{completedCount}</strong>
              <small>things you've finished</small>
            </div>
          </article>

          <article className="todo-stat-card todo-stat-priority">
            <span className="todo-stat-icon">✦</span>
            <div>
              <span className="todo-stat-label">PRIORITIES</span>
              <strong>{highPriorityCount}</strong>
              <small>important tasks</small>
            </div>
          </article>
        </section>

        <section className="todo-quick-add">
          <div className="todo-quick-add-icon" aria-hidden="true">
            +
          </div>

          <input
            value={newTask}
            onChange={(event) => setNewTask(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void addTask();
              }
            }}
            placeholder="Add something to your list..."
            aria-label="New task"
            disabled={isAdding}
          />

          <button
            type="button"
            onClick={() => void addTask()}
            disabled={!newTask.trim() || isAdding}
          >
            {isAdding ? "Adding..." : "Add task"}{" "}
            <span aria-hidden="true">↗</span>
          </button>
        </section>

        {error && (
          <div className="todo-api-message" role="alert">
            <p>{error}</p>
            <button type="button" onClick={retryLoading}>
              Retry
            </button>
          </div>
        )}

        {/* Voice assistant */}
        <section className="todo-voice-card">
          <div className="todo-voice-content">
            <div className="todo-voice-icon" aria-hidden="true">
              ♩
            </div>

            <div>
              <h3>Hello, {user?.name || "there"}!</h3>
              <p>
                {todoVoice.message ||
                  "Welcome to your list. What would you like to get done today?"}
              </p>
            </div>
          </div>

          <div className="todo-voice-actions">
            <button
              type="button"
              onClick={
                todoVoice.isActive
                  ? todoVoice.stopVoice
                  : todoVoice.startVoice
              }
              disabled={todoVoice.phase === "saving"}
            >
              {todoVoice.phase === "listening"
                ? "Stop listening"
                : todoVoice.phase === "confirming"
                  ? "Stop voice"
                  : todoVoice.phase === "saving"
                    ? "Saving..."
                    : "🎙 Start talking"}
            </button>
          </div>

          {todoVoice.transcript && (
            <p className="todo-voice-transcript">
              <strong>Heard:</strong> {todoVoice.transcript}
            </p>
          )}

          {todoVoice.pendingTasks.length > 0 && (
            <div className="todo-voice-pending">
              <strong>Tasks I understood:</strong>
              <ul>
                {todoVoice.pendingTasks.map((task, index) => (
                  <li key={`${index}-${task}`}>{task}</li>
                ))}
              </ul>
            </div>
          )}

          {todoVoice.phase === "confirming" && (
            <div className="todo-voice-actions">
              <button type="button" onClick={todoVoice.confirmTasks}>
                Yes, save tasks
              </button>

              <button type="button" onClick={todoVoice.cancelTasks}>
                No, cancel
              </button>
            </div>
          )}

          {todoVoice.error && (
            <p className="todo-voice-error" role="alert">
              {todoVoice.error}
            </p>
          )}
        </section>

        <section className="todo-list-section">
          <div className="todo-section-heading">
            <div>
              <span className="todo-section-kicker">YOUR PLANNER</span>
              <h2>
                {view === "today"
                  ? "Today's list"
                  : views.find((item) => item.id === view)?.label}
              </h2>
            </div>

            <span className="todo-task-count">
              {visibleTasks.length} tasks
            </span>
          </div>

          <nav className="todo-filters" aria-label="Task filters">
            {views.map((item) => (
              <button
                type="button"
                key={item.id}
                className={view === item.id ? "active" : ""}
                onClick={() => setView(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="todo-task-list">
            {isLoading ? (
              <div className="todo-empty">
                <h3>Loading your list...</h3>
                <p>Just a moment while we fetch your tasks.</p>
              </div>
            ) : visibleTasks.length === 0 ? (
              <div className="todo-empty">
                <span aria-hidden="true">✿</span>
                <h3>Nothing here just yet</h3>
                <p>
                  Take a breath. You can add something whenever you're ready.
                </p>
              </div>
            ) : (
              visibleTasks.map((task) => {
                const priorityLabel = getPriorityLabel(task.priority);

                return (
                  <article
                    className={`todo-task-card ${task.completed ? "completed" : ""}`}
                    key={task.id}
                  >
                    <button
                      type="button"
                      className="todo-task-check"
                      aria-label={
                        task.completed
                          ? "Mark as incomplete"
                          : "Mark as complete"
                      }
                      disabled={busyTaskIds.includes(task.id)}
                      onClick={() => void toggleTask(task)}
                    >
                      {task.completed && <span>✓</span>}
                    </button>

                    <div className="todo-task-info">
                      <h3>{task.title}</h3>

                      <div className="todo-task-meta">
                        {task.category && (
                          <span className="todo-category">
                            {task.category}
                          </span>
                        )}

                        <span
                          className={`todo-priority priority-${priorityLabel.toLowerCase()}`}
                        >
                          {priorityLabel}
                        </span>

                        {task.due_date && (
                          <span className="todo-category">
                            {task.due_date}
                          </span>
                        )}

                        {task.due_time && (
                          <span className="todo-category">
                            {task.due_time.slice(0, 5)}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="todo-task-flower" aria-hidden="true">
                      {task.completed ? "✧" : "·"}
                    </span>
                  </article>
                );
              })
            )}
          </div>
        </section>

        {/* What's next feature */}
        <section className="todo-forgot-card">
          <span className="todo-forgot-symbol" aria-hidden="true">
            ✧
          </span>

          <div>
            <h3>Lost track of your day?</h3>
            <p>Let's find one small thing to focus on next.</p>
          </div>

          <button
            type="button"
            className="todo-forgot-note"
            onClick={() => setShowNextStep((previous) => !previous)}
          >
            {showNextStep ? "Hide suggestion ↑" : "What's next? →"}
          </button>

          {showNextStep && (
            <div className="todo-next-step">
              {nextTask ? (
                <>
                  <span className="todo-section-kicker">YOUR NEXT STEP</span>

                  <h3>{nextTask.title}</h3>

                  <p>
                    {nextTask.due_date
                      ? `Due ${nextTask.due_date}`
                      : "No due date set"}
                    {nextTask.due_time
                      ? ` at ${nextTask.due_time.slice(0, 5)}`
                      : ""}
                  </p>

                  <span
                    className={`todo-priority priority-${getPriorityLabel(
                      nextTask.priority,
                    ).toLowerCase()}`}
                  >
                    {getPriorityLabel(nextTask.priority)} priority
                  </span>

                  <p>Take it one step at a time. You've got this!</p>

                  <button
                    type="button"
                    onClick={() => void toggleTask(nextTask)}
                    disabled={busyTaskIds.includes(nextTask.id)}
                  >
                    {busyTaskIds.includes(nextTask.id)
                      ? "Updating..."
                      : "Mark as completed ✓"}
                  </button>
                </>
              ) : (
                <>
                  <span className="todo-section-kicker">ALL CAUGHT UP</span>
                  <h3>Your list is clear!</h3>
                  <p>
                    You don't have any pending tasks. Take a break or add
                    something new whenever you're ready.
                  </p>
                </>
              )}
            </div>
          )}
        </section>

        <footer className="todo-footer">
          <span>Made for the moments that matter.</span>
          <span>WOICELY ✳</span>
        </footer>
      </main>
    </div>
  );
}

export default TodoPage;
