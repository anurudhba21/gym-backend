// server.js - Complete Backend for Gym Tracker
const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Database setup (SQLite for simplicity - file-based, permanent storage)
const dbPath = path.join(__dirname, 'gym_tracker.db');
const db = new sqlite3.Database(dbPath);

// Create workouts table if it doesn't exist
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS workouts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    day TEXT NOT NULL,
    wentToGym BOOLEAN NOT NULL,
    workType TEXT NOT NULL,
    weight REAL,
    intensity INTEGER NOT NULL,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
});

// API Routes

// Get all workouts
app.get('/api/workouts', (req, res) => {
  db.all('SELECT * FROM workouts ORDER BY date DESC', (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({
      message: 'success',
      data: rows
    });
  });
});

// Get single workout
app.get('/api/workouts/:id', (req, res) => {
  const id = req.params.id;
  db.get('SELECT * FROM workouts WHERE id = ?', [id], (err, row) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    if (row) {
      res.json({
        message: 'success',
        data: row
      });
    } else {
      res.status(404).json({ message: 'Workout not found' });
    }
  });
});

// Add new workout
app.post('/api/workouts', (req, res) => {
  const { date, day, wentToGym, workType, weight, intensity } = req.body;
  
  // Validation
  if (!date || !day || wentToGym === undefined || !workType || intensity === undefined) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const sql = `INSERT INTO workouts (date, day, wentToGym, workType, weight, intensity)
               VALUES (?, ?, ?, ?, ?, ?)`;
  
  db.run(sql, [date, day, wentToGym, workType, weight || null, intensity], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    
    // Return the created workout
    db.get('SELECT * FROM workouts WHERE id = ?', [this.lastID], (err, row) => {
      if (err) {
        res.status(500).json({ error: err.message });
        return;
      }
      res.json({
        message: 'Workout created successfully',
        data: row
      });
    });
  });
});

// Update workout
app.put('/api/workouts/:id', (req, res) => {
  const id = req.params.id;
  const { date, day, wentToGym, workType, weight, intensity } = req.body;
  
  const sql = `UPDATE workouts 
               SET date = ?, day = ?, wentToGym = ?, workType = ?, weight = ?, intensity = ?
               WHERE id = ?`;
  
  db.run(sql, [date, day, wentToGym, workType, weight || null, intensity, id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    
    if (this.changes === 0) {
      res.status(404).json({ message: 'Workout not found' });
      return;
    }
    
    // Return updated workout
    db.get('SELECT * FROM workouts WHERE id = ?', [id], (err, row) => {
      if (err) {
        res.status(500).json({ error: err.message });
        return;
      }
      res.json({
        message: 'Workout updated successfully',
        data: row
      });
    });
  });
});

// Delete workout
app.delete('/api/workouts/:id', (req, res) => {
  const id = req.params.id;
  
  db.run('DELETE FROM workouts WHERE id = ?', [id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    
    if (this.changes === 0) {
      res.status(404).json({ message: 'Workout not found' });
      return;
    }
    
    res.json({ message: 'Workout deleted successfully' });
  });
});

// Get analytics data
app.get('/api/analytics', (req, res) => {
  const queries = {
    totalWorkouts: 'SELECT COUNT(*) as count FROM workouts WHERE wentToGym = 1',
    avgIntensity: 'SELECT AVG(intensity) as avg FROM workouts WHERE wentToGym = 1',
    workoutTypes: `SELECT workType, COUNT(*) as count 
                   FROM workouts 
                   WHERE wentToGym = 1 
                   GROUP BY workType`,
    monthlyData: `SELECT 
                    strftime('%Y-%m', date) as month,
                    COUNT(*) as workouts,
                    AVG(intensity) as avgIntensity
                  FROM workouts 
                  WHERE wentToGym = 1 
                  GROUP BY strftime('%Y-%m', date)
                  ORDER BY month`,
    weightProgress: `SELECT date, weight 
                     FROM workouts 
                     WHERE wentToGym = 1 AND weight IS NOT NULL 
                     ORDER BY date DESC 
                     LIMIT 30`
  };

  Promise.all([
    new Promise((resolve, reject) => {
      db.get(queries.totalWorkouts, (err, row) => {
        if (err) reject(err);
        else resolve(row.count);
      });
    }),
    new Promise((resolve, reject) => {
      db.get(queries.avgIntensity, (err, row) => {
        if (err) reject(err);
        else resolve(row.avg ? Number(row.avg.toFixed(1)) : 0);
      });
    }),
    new Promise((resolve, reject) => {
      db.all(queries.workoutTypes, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    }),
    new Promise((resolve, reject) => {
      db.all(queries.monthlyData, (err, rows) => {
        if (err) reject(err);
        else resolve(rows.map(row => ({
          ...row,
          avgIntensity: row.avgIntensity ? Number(row.avgIntensity.toFixed(1)) : 0
        })));
      });
    }),
    new Promise((resolve, reject) => {
      db.all(queries.weightProgress, (err, rows) => {
        if (err) reject(err);
        else resolve(rows.reverse()); // Reverse to show chronological order
      });
    })
  ])
  .then(([totalWorkouts, avgIntensity, workoutTypes, monthlyData, weightProgress]) => {
    res.json({
      message: 'success',
      data: {
        totalWorkouts,
        avgIntensity,
        workoutTypes,
        monthlyData,
        weightProgress
      }
    });
  })
  .catch(err => {
    res.status(500).json({ error: err.message });
  });
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'Gym Tracker API is running!',
    timestamp: new Date().toISOString()
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Gym Tracker API running on port ${PORT}`);
  console.log(`📊 Database: ${dbPath}`);
  console.log(`🔗 Health check: http://localhost:${PORT}/health`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down gracefully...');
  db.close((err) => {
    if (err) {
      console.error('Error closing database:', err.message);
    } else {
      console.log('✅ Database connection closed.');
    }
    process.exit(0);
  });
});