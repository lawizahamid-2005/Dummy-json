DummyJSON — Mock REST API & Custom Data Studio
A full-stack mock REST API portal and Custom JSON Studio built with Node.js, Express, React.js (Vite), Tailwind CSS, EJS, and MongoDB. Create your own custom DummyJSON endpoints or query ready-made datasets with pagination, search, sorting, field selection, and CRUD routes.
Features
Custom Mock API Studio (/custom): Publish your own JSON arrays or objects under custom slugs (e.g., /api/custom/students).
Smart Collection Queries: Supports ?limit=, ?skip=, ?q= search, ?select=, ?sortBy=, ?order=, single-item lookup (/:id), and POST /add, PUT, PATCH, DELETE.
Built-in Mock Resources: Ready-to-use /api/posts, /api/products, /api/users, /api/recipes, /api/carts, /api/comments, /api/quotes, and /api/todos.
Interactive Docs & Multilingual Guide: Live API playground (/docs) and complete single-page guide (/guide) in English, Roman Urdu, and Urdu.
MongoDB with Auto-Fallback: Persists data in MongoDB when MONGODB_URI is configured, or runs seamlessly with the built-in seeded store.
Tech Stack
Frontend: React.js, Vite, Tailwind CSS, EJS
Backend: Node.js, Express.js (TypeScript via tsx)
Database: MongoDB (mongodb native driver)
Run Locally
Prerequisites
Node.js (v18 or higher)
npm
Setup Steps
Clone the repository:
Bash
git clone https://github.com/lawizahamid-2005/Dummy-json.git
cd Dummy-json
Install dependencies:
Bash
npm install
(Optional) Configure environment variables by copying .env.example to .env if you want to connect your own MongoDB database:
Env
MONGODB_URI=your_mongodb_connection_string
MONGODB_DB_NAME=dummyjson_clone
Start the development server:
Bash
npm run dev
Open your browser at:
Code
http://localhost:3000
Using in a React.js App
Fetch your custom or built-in endpoints directly from any React.js component (CORS is enabled):
Jsx
import { useEffect, useState } from 'react';

export default function StudentsList() {
  const [students, setStudents] = useState([]);

  useEffect(() => {
    fetch('http://localhost:3000/api/custom/students?limit=10')
      .then((res) => res.json())
      .then((data) => setStudents(data.students || []));
  }, []);

  return (
    <ul>
      {students.map((student) => (
        <li key={student.id}>{student.name} — {student.city}</li>
      ))}
    </ul>
  );
}
Available Scripts
npm run dev — Start the development server on port 3000
npm run build — Build the production bundle with Vite
npm start — Run the production server
npm run lint — Type-check TypeScript files
