# 🚀 Real-Time Project Collaboration Backend

A Node.js + Express + MongoDB + **Socket.IO** backend enabling interns to collaborate on shared projects in real-time — with live chat, kanban task boards, typing indicators, and online presence tracking.

---

## 📁 Project Structure

```
realtime-collab/
├── config/
│   └── db.js                        # MongoDB connection
├── controllers/
│   ├── authController.js            # Register, Login, Me, All Users
│   ├── projectController.js         # Project CRUD + members + activity feed
│   ├── taskController.js            # Task CRUD + checklist + real-time broadcast
│   └── messageController.js         # Chat history, edit, delete
├── middleware/
│   └── authMiddleware.js            # JWT protect, adminOnly, projectMember, socketAuth
├── models/
│   ├── User.js                      # User + isOnline tracking
│   ├── Project.js                   # Project + members[]
│   ├── Task.js                      # Task + kanban status + checklist + activeUsers
│   ├── Message.js                   # Chat messages + replyTo
│   └── ActivityLog.js               # Real-time activity feed log
├── routes/
│   ├── authRoutes.js
│   ├── projectRoutes.js
│   └── projectNestedRoutes.js       # /tasks and /messages under a project
├── socket/
│   └── socketHandler.js             # ⭐ All Socket.IO real-time events
├── .env.example
├── package.json
└── server.js                        # HTTP + Socket.IO server
```

---

## ⚙️ Setup & Run

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Set MONGO_URI, JWT_SECRET, CORS_ORIGIN

# 3. Start server
npm run dev      # development
npm start        # production
```

Server: `http://localhost:5000`
WebSocket: `ws://localhost:5000`

---

## 🔐 Authentication

**HTTP routes:** Pass JWT in header:
```
Authorization: Bearer <your_token>
```

**Socket.IO connection:** Pass JWT in auth object:
```javascript
const socket = io('http://localhost:5000', {
  auth: { token: 'your_jwt_token' }
});
```

---

## 📡 REST API Endpoints

### Auth
| Method | Endpoint           | Description                    |
|--------|--------------------|--------------------------------|
| POST   | /api/auth/register | Register                       |
| POST   | /api/auth/login    | Login, get token               |
| GET    | /api/auth/me       | My profile + projects          |
| GET    | /api/auth/users    | All users (for adding members) |

---

### Projects
| Method | Endpoint                            | Description                   |
|--------|-------------------------------------|-------------------------------|
| POST   | /api/projects                       | Create a project              |
| GET    | /api/projects                       | My projects                   |
| GET    | /api/projects/:id                   | Single project + members      |
| PUT    | /api/projects/:id                   | Update project                |
| DELETE | /api/projects/:id                   | Delete project (owner only)   |
| POST   | /api/projects/:id/members           | Add a member                  |
| DELETE | /api/projects/:id/members/:userId   | Remove a member               |
| GET    | /api/projects/:projectId/activity   | Activity feed (last 50 logs)  |

**Create Project Body:**
```json
{
  "name": "Intern Dashboard v2",
  "description": "Redesign of the intern management portal",
  "color": "#1a73e8",
  "deadline": "2025-09-01",
  "tags": ["frontend", "ux", "react"]
}
```

**Add Member Body:**
```json
{
  "userId": "<user_id>",
  "role": "editor"
}
```
> Roles: `owner` | `editor` | `viewer`

---

### Tasks (nested under a project)
| Method | Endpoint                                              | Description                  |
|--------|-------------------------------------------------------|------------------------------|
| POST   | /api/projects/:projectId/tasks                        | Create task                  |
| GET    | /api/projects/:projectId/tasks                        | All tasks (+ kanban grouped) |
| GET    | /api/projects/:projectId/tasks/:taskId                | Single task                  |
| PUT    | /api/projects/:projectId/tasks/:taskId                | Update task                  |
| PATCH  | /api/projects/:projectId/tasks/:taskId/checklist/:idx | Toggle checklist item        |
| DELETE | /api/projects/:projectId/tasks/:taskId                | Delete task                  |

**Create Task Body:**
```json
{
  "title": "Design Login Screen",
  "description": "Create Figma mockup and implement with React",
  "assignedTo": ["<user_id_1>", "<user_id_2>"],
  "deadline": "2025-08-15",
  "priority": "high",
  "status": "todo",
  "tags": ["design", "frontend"],
  "checklist": [
    { "text": "Create Figma wireframe" },
    { "text": "Get approval from admin" },
    { "text": "Implement in React" }
  ]
}
```

**Task Statuses (Kanban columns):**
`todo` → `in-progress` → `in-review` → `done`

**GET /tasks response includes kanban view:**
```json
{
  "total": 8,
  "kanban": {
    "todo":        [...],
    "in-progress": [...],
    "in-review":   [...],
    "done":        [...]
  },
  "data": [...]
}
```

---

### Chat Messages
| Method | Endpoint                                          | Description          |
|--------|---------------------------------------------------|----------------------|
| GET    | /api/projects/:projectId/messages                 | Chat history         |
| PUT    | /api/projects/:projectId/messages/:messageId      | Edit a message       |
| DELETE | /api/projects/:projectId/messages/:messageId      | Delete a message     |

> New messages are sent via Socket.IO `message:send` event — not via REST.

---

## 🔌 Socket.IO Real-Time Events

### Connection
```javascript
const socket = io('http://localhost:5000', {
  auth: { token: 'your_jwt_token' }
});
```

---

### Events You EMIT (Client → Server)

| Event                | Payload                                    | Description                        |
|----------------------|--------------------------------------------|------------------------------------|
| `project:join`       | `projectId`                                | Join a project room                |
| `project:leave`      | `projectId`                                | Leave a project room               |
| `message:send`       | `{ projectId, content, replyTo? }`         | Send a chat message                |
| `message:typing`     | `{ projectId }`                            | Start typing indicator             |
| `message:stop_typing`| `{ projectId }`                            | Stop typing indicator              |
| `task:open`          | `{ projectId, taskId }`                    | Viewing a task (shows presence)    |
| `task:close`         | `{ projectId, taskId }`                    | Stopped viewing a task             |
| `task:move`          | `{ projectId, taskId, newStatus }`         | Drag-drop kanban column change     |

---

### Events You LISTEN TO (Server → Client)

| Event                   | Payload                                   | Description                        |
|-------------------------|-------------------------------------------|------------------------------------|
| `presence:joined`       | `{ user, projectId }`                     | Someone entered the project        |
| `presence:left`         | `{ user, projectId }`                     | Someone left the project view      |
| `presence:offline`      | `{ userId }`                              | User disconnected                  |
| `presence:online_members`| `{ projectId, members[] }`              | Current online members on join     |
| `message:received`      | `{ message }`                             | New chat message                   |
| `message:typing`        | `{ user, projectId }`                     | Someone is typing                  |
| `message:stop_typing`   | `{ userId, projectId }`                   | Someone stopped typing             |
| `message:edited`        | `{ message }`                             | A message was edited               |
| `message:deleted`       | `{ messageId }`                           | A message was deleted              |
| `task:created`          | `{ task }`                                | New task added to project          |
| `task:updated`          | `{ task, changedBy }`                     | Task was updated (via REST)        |
| `task:deleted`          | `{ taskId }`                              | Task was removed                   |
| `task:moved`            | `{ taskId, newStatus, task, movedBy }`    | Task dragged to new kanban column  |
| `task:user_viewing`     | `{ taskId, user }`                        | Someone opened a task              |
| `task:user_left`        | `{ taskId, userId }`                      | Someone closed a task              |
| `task:checklist_updated`| `{ taskId, checklist, updatedBy }`        | Checklist item toggled             |
| `project:updated`       | `{ project }`                             | Project details changed            |
| `project:member_added`  | `{ member }`                              | New member joined project          |
| `project:member_removed`| `{ userId }`                              | Member removed from project        |
| `project:deleted`       | `{ projectId }`                           | Project was deleted                |

---

## 🧪 Quick Test Flow (Postman + Browser Console)

1. Register 2 users → get tokens
2. User 1: `POST /api/projects` → create project, copy `_id`
3. User 1: `POST /api/projects/:id/members` → add User 2
4. Both users connect socket with their tokens
5. Both emit `project:join` with the project ID
6. User 1 emits `message:send` → User 2 receives `message:received`
7. User 2 emits `task:move` → User 1 sees live kanban update

---

## 🛠️ Tech Stack

| Tool        | Purpose                              |
|-------------|--------------------------------------|
| Node.js     | Runtime                              |
| Express.js  | HTTP API framework                   |
| MongoDB     | Database                             |
| Mongoose    | ODM                                  |
| Socket.IO   | Real-time bidirectional events       |
| JWT         | Authentication (HTTP + WebSocket)    |
| bcryptjs    | Password hashing                     |
