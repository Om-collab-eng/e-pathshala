/**
 * db/seedComprehensiveQuizzes.js
 * Seeds comprehensive, high-quality, verified quizzes and questions for Librika books.
 * Compatible with SQLite, PostgreSQL, and MariaDB/MySQL.
 */

const { query } = require('../db');

const SEED_QUIZZES = [
  {
    id: 1,
    book_id: 1,
    title: "Physics: Mechanics, Motion & Energy",
    description: "Deep comprehension quiz on Newton's laws, kinematics, work-energy theorem, and momentum conservation.",
    subject: "Physics",
    class_name: "Class 11-12",
    duration_minutes: 15,
    total_marks: 5,
    passing_percentage: 60,
    difficulty: "MEDIUM",
    questions: [
      {
        question: "According to Newton's First Law of Motion, what condition is necessary for an object to maintain a constant velocity?",
        options: [
          "A continuous positive net external force must act in the direction of motion",
          "The net external force acting on the object must be zero",
          "The frictional force must exceed the gravitational force",
          "The object must have zero kinetic energy"
        ],
        correct_answer: "The net external force acting on the object must be zero",
        explanation: "Newton's First Law (Law of Inertia) states that an object at rest stays at rest, and an object in uniform motion stays in uniform motion unless acted upon by a non-zero net external force."
      },
      {
        question: "If a sports car accelerates uniformly from 0 to 20 m/s in 4 seconds, what is its acceleration and total distance covered?",
        options: [
          "Acceleration = 5 m/s², Distance = 40 meters",
          "Acceleration = 4 m/s², Distance = 80 meters",
          "Acceleration = 5 m/s², Distance = 80 meters",
          "Acceleration = 2.5 m/s², Distance = 20 meters"
        ],
        correct_answer: "Acceleration = 5 m/s², Distance = 40 meters",
        explanation: "Acceleration a = (v - u)/t = (20 - 0)/4 = 5 m/s². Distance s = ut + 0.5*a*t² = 0 + 0.5*(5)*(16) = 40 meters."
      },
      {
        question: "Under the Work-Energy Theorem, what does the net work done on a body equal?",
        options: [
          "The rate of change of momentum",
          "The net change in its total mechanical potential energy",
          "The net change in its kinetic energy",
          "The product of force and instantaneous velocity"
        ],
        correct_answer: "The net change in its kinetic energy",
        explanation: "The Work-Energy Theorem states that the net work done by all forces acting on a particle equals the change in its kinetic energy: W_net = ΔK = 0.5*m*v_f² - 0.5*m*v_i²."
      },
      {
        question: "In an isolated system with no external forces, which principle explains why a firing rifle recoils backward when launching a bullet forward?",
        options: [
          "Conservation of Linear Momentum",
          "Conservation of Gravitational Potential Energy",
          "Newton's Law of Universal Gravitation",
          "Archimedes' Buoyancy Principle"
        ],
        correct_answer: "Conservation of Linear Momentum",
        explanation: "Since initial momentum is zero and no external horizontal forces act on the isolated rifle-bullet system, total momentum remains zero: m_bullet * v_bullet + M_rifle * V_recoil = 0."
      },
      {
        question: "What happens to the gravitational force between two masses if the distance between their centers of mass is doubled?",
        options: [
          "The force is halved (decreases by 50%)",
          "The force is reduced to one-fourth (1/4) of its original value",
          "The force is doubled",
          "The force remains unchanged"
        ],
        correct_answer: "The force is reduced to one-fourth (1/4) of its original value",
        explanation: "Newton's Law of Gravitation states F = G*(m1*m2)/r². Because force is inversely proportional to the square of distance (1/r²), doubling the distance (2r) reduces force by a factor of 2² = 4."
      }
    ]
  },
  {
    id: 2,
    book_id: 2,
    title: "English Literature: To Kill a Mockingbird Analysis",
    description: "Reading comprehension and thematic analysis of Harper Lee's classic novel of justice, empathy, and moral courage in Maycomb.",
    subject: "English Literature",
    class_name: "Class 9-12",
    duration_minutes: 15,
    total_marks: 5,
    passing_percentage: 60,
    difficulty: "MEDIUM",
    questions: [
      {
        question: "What core moral lesson does Atticus Finch teach Scout regarding empathy and understanding other human beings?",
        options: [
          "Always follow community traditions regardless of personal belief",
          "You never really understand a person until you climb into their skin and walk around in it",
          "True courage is carrying a weapon when facing danger",
          "People should be judged solely by their family lineage and social standing"
        ],
        correct_answer: "You never really understand a person until you climb into their skin and walk around in it",
        explanation: "In Chapter 3, Atticus teaches Scout that true empathy requires stepping into someone else's perspective before passing judgment on their actions."
      },
      {
        question: "In the novel's central metaphor, why is it considered a sin to kill a mockingbird?",
        options: [
          "Mockingbirds are an endangered species protected by federal game laws",
          "Mockingbirds don't eat up people's gardens or nest in corncribs; they don't do one thing but sing their hearts out for us",
          "Mockingbirds symbolize bad fortune in Southern superstition",
          "Mockingbirds are aggressive defenders of innocent prey"
        ],
        correct_answer: "Mockingbirds don't eat up people's gardens or nest in corncribs; they don't do one thing but sing their hearts out for us",
        explanation: "Miss Maudie and Atticus explain that mockingbirds produce pure music without harming crops or people, making them symbolic of innocent beings like Tom Robinson and Boo Radley."
      },
      {
        question: "During Tom Robinson's trial, what physical disability establishes that he could not have committed the physical assault alleged by Mayella Ewell?",
        options: [
          "He was completely deaf in his right ear",
          "His left arm was twelve inches shorter than his right and hung limp, having been mangled in a cotton gin",
          "He walked with a heavy limp due to a childhood injury",
          "He was visually impaired without corrective lenses"
        ],
        correct_answer: "His left arm was twelve inches shorter than his right and hung limp, having been mangled in a cotton gin",
        explanation: "Tom's left arm was crippled in a cotton gin accident when he was a boy, making it physically impossible for him to have choked Mayella and bruised the right side of her face with his left hand."
      },
      {
        question: "How does Atticus define 'real courage' when explaining why he insisted Jem read to Mrs. Henry Lafayette Dubose?",
        options: [
          "Standing up to a physical fight without showing fear",
          "It's when you know you're licked before you begin, but you begin anyway and see it through no matter what",
          "Winning a lawsuit against overwhelming societal prejudice",
          "Risking one's social reputation to rescue property from a burning house"
        ],
        correct_answer: "It's when you know you're licked before you begin, but you begin anyway and see it through no matter what",
        explanation: "Atticus wanted Jem to see that Mrs. Dubose's battle to conquer her morphine addiction before dying was true moral courage, far greater than a man with a gun."
      },
      {
        question: "At the conclusion of the novel, why does Sheriff Heck Tate insist that Bob Ewell fell on his own knife?",
        options: [
          "He feared Bob Ewell's family would file a retaliatory lawsuit against Maycomb county",
          "To protect the intensely reclusive Boo (Arthur) Radley from being dragged into the public spotlight",
          "Because he believed Scout had accidentally dropped the weapon",
          "He wanted to close the police investigation without paperwork"
        ],
        correct_answer: "To protect the intensely reclusive Boo (Arthur) Radley from being dragged into the public spotlight",
        explanation: "Heck Tate recognizes that Arthur Radley risked his life to save Jem and Scout. Bringing the painfully shy Boo into court would be like shooting a mockingbird."
      }
    ]
  },
  {
    id: 3,
    book_id: 3,
    title: "Computer Science: Algorithms, Data Structures & Complexity",
    description: "Foundational algorithms quiz covering Big-O complexity, divide-and-conquer, graph traversals, and dynamic programming.",
    subject: "Computer Science",
    class_name: "Class 11-College",
    duration_minutes: 15,
    total_marks: 5,
    passing_percentage: 60,
    difficulty: "MEDIUM",
    questions: [
      {
        question: "What is the worst-case and average-case time complexity of Merge Sort on an array of n elements?",
        options: [
          "Worst-case O(n²), Average-case O(n log n)",
          "Worst-case O(n log n), Average-case O(n log n)",
          "Worst-case O(log n), Average-case O(n)",
          "Worst-case O(n), Average-case O(n log n)"
        ],
        correct_answer: "Worst-case O(n log n), Average-case O(n log n)",
        explanation: "Merge Sort repeatedly divides the array in half (log n levels) and performs O(n) work merging per level. Its recurrence T(n) = 2T(n/2) + O(n) yields Θ(n log n) in all cases (worst, average, and best)."
      },
      {
        question: "Which data structure provides O(1) average-time complexity for search, insert, and delete operations?",
        options: [
          "Balanced Binary Search Tree (AVL Tree)",
          "Hash Table with a uniform hash function",
          "Sorted Array",
          "Doubly-Linked List"
        ],
        correct_answer: "Hash Table with a uniform hash function",
        explanation: "Hash tables with good hashing and collision resolution (chaining or open addressing) achieve O(1) expected time for lookup, insertion, and deletion."
      },
      {
        question: "In graph algorithms, what is the key difference between Breadth-First Search (BFS) and Depth-First Search (DFS)?",
        options: [
          "BFS uses a Queue and finds shortest paths in unweighted graphs; DFS uses a Stack (or recursion) and explores deepest paths first",
          "BFS works only on directed acyclic graphs; DFS works only on bipartite graphs",
          "BFS requires O(V²) space; DFS requires zero extra memory",
          "BFS can find negative weight cycles; DFS cannot"
        ],
        correct_answer: "BFS uses a Queue and finds shortest paths in unweighted graphs; DFS uses a Stack (or recursion) and explores deepest paths first",
        explanation: "BFS explores vertex neighborhoods level-by-level using a FIFO queue, guaranteeing shortest path lengths in unweighted graphs. DFS explores paths to maximum depth before backtracking using a LIFO stack."
      },
      {
        question: "What are the two essential characteristics required for a problem to be solvable via Dynamic Programming?",
        options: [
          "Sorted input array and constant memory footprint",
          "Optimal substructure and overlapping subproblems",
          "Greedy choice property and deterministic randomness",
          "Monotonicity and linear separability"
        ],
        correct_answer: "Optimal substructure and overlapping subproblems",
        explanation: "Dynamic programming applies when an optimal solution to the problem contains optimal solutions to subproblems (optimal substructure) and the same subproblems are solved repeatedly (overlapping subproblems)."
      },
      {
        question: "In Dijkstra's single-source shortest path algorithm, what type of graph edge weights are strictly not supported?",
        options: [
          "Floating-point decimal weights",
          "Negative edge weights",
          "Zero-weight edges",
          "Large prime number weights"
        ],
        correct_answer: "Negative edge weights",
        explanation: "Dijkstra assumes that once a vertex distance is finalized (visited), no shorter path to it can be found. Negative edge weights violate this greedy assumption, requiring algorithms like Bellman-Ford instead."
      }
    ]
  },
  {
    id: 4,
    book_id: 4,
    title: "History & Civilization: Empires, Freedom & Cultural Evolution",
    description: "Historical literacy assessment covering ancient civilization, the Mauryan and Mughal administrations, and India's independence movement.",
    subject: "History & Civilization",
    class_name: "Class 8-12",
    duration_minutes: 15,
    total_marks: 5,
    passing_percentage: 60,
    difficulty: "MEDIUM",
    questions: [
      {
        question: "Which urban planning feature distinguishes major Harappan (Indus Valley) sites such as Mohenjo-Daro and Harappa?",
        options: [
          "Irregular zigzag alleyways without drainage",
          "A grid system of streets with sophisticated covered brick drainage networks and public baths",
          "Massive stone pyramids built as royal tombs",
          "Castles surrounded by deep sea-water moats"
        ],
        correct_answer: "A grid system of streets with sophisticated covered brick drainage networks and public baths",
        explanation: "Indus Valley civilization cities were renowned for advanced civic engineering, including standardized baked-brick architecture, north-south/east-west grid roads, and house drains connected to main covered sewers."
      },
      {
        question: "Following which historic battle did Emperor Ashoka renounced aggressive military conquest in favor of 'Dhamma Vijaya' (victory through righteousness)?",
        options: [
          "Battle of Hydaspes",
          "Kalinga War",
          "Battle of Tarain",
          "Battle of Panipat"
        ],
        correct_answer: "Kalinga War",
        explanation: "Fought circa 261 BCE, the bloody Kalinga War caused over 100,000 casualties. Deeply remorseful, Ashoka embraced Buddhism and inscribed his rock edicts advocating non-violence (ahimsa) and moral conduct."
      },
      {
        question: "Who was the chief architect and chairman of the Drafting Committee of the Indian Constitution?",
        options: [
          "Dr. Rajendra Prasad",
          "Dr. Bhimrao Ramji Ambedkar",
          "Sardar Vallabhbhai Patel",
          "Jawaharlal Nehru"
        ],
        correct_answer: "Dr. Bhimrao Ramji Ambedkar",
        explanation: "Dr. B.R. Ambedkar chaired the Drafting Committee appointed on August 29, 1947, and is celebrated as the Father of the Indian Constitution."
      },
      {
        question: "What was the immediate spark that initiated the 1857 revolt (the First War of Indian Independence) among sepoys at Meerut and Barrackpore?",
        options: [
          "The introduction of the new Enfield rifle cartridge rumored to be greased with animal fat",
          "The imposition of a salt tax on local artisans",
          "The cancellation of postal telegram services",
          "The construction of the first railway line between Bombay and Thane"
        ],
        correct_answer: "The introduction of the new Enfield rifle cartridge rumored to be greased with animal fat",
        explanation: "The paper cartridges for the new Enfield rifle had to be bitten open before loading, offending religious beliefs of both Hindu and Muslim sepoys who believed cow and pig fat were used as lubricant."
      },
      {
        question: "In March 1930, Mahatma Gandhi launched the Civil Disobedience Movement with which iconic 240-mile non-violent march?",
        options: [
          "The Bardoli Satyagraha",
          "The Dandi Salt March",
          "The Champaran Satyagraha",
          "The Non-Cooperation Tour"
        ],
        correct_answer: "The Dandi Salt March",
        explanation: "Gandhi marched 240 miles from Sabarmati Ashram to Dandi on the Gujarat coast, making salt from seawater to break the British salt monopoly, sparking nationwide civil disobedience."
      }
    ]
  },
  {
    id: 5,
    book_id: 5,
    title: "Mathematics: Calculus, Analytical Geometry & Vectors",
    description: "Calculus and analytical geometry quiz evaluating differentiation, definite integrals, conic sections, and vector calculus.",
    subject: "Mathematics",
    class_name: "Class 11-12",
    duration_minutes: 15,
    total_marks: 5,
    passing_percentage: 60,
    difficulty: "MEDIUM",
    questions: [
      {
        question: "What is the derivative with respect to x of f(x) = ln(3x² + 5)?",
        options: [
          "6x / (3x² + 5)",
          "1 / (3x² + 5)",
          "6x * ln(3x² + 5)",
          "3 / (6x + 5)"
        ],
        correct_answer: "6x / (3x² + 5)",
        explanation: "By the chain rule, d/dx[ln(u)] = (1/u) * du/dx. For u = 3x² + 5, du/dx = 6x, so f'(x) = 6x / (3x² + 5)."
      },
      {
        question: "What is the value of the definite integral ∫ from 0 to 2 of (3x² + 4x) dx?",
        options: [
          "16",
          "12",
          "20",
          "24"
        ],
        correct_answer: "16",
        explanation: "The antiderivative is F(x) = x³ + 2x². Evaluating from 0 to 2: F(2) = (2)³ + 2*(2)² = 8 + 8 = 16. F(0) = 0. So the integral evaluates to 16."
      },
      {
        question: "For two vectors A = (2, 3, 1) and B = (1, -2, 2), what is their dot product (A · B)?",
        options: [
          "-2",
          "0 (the vectors are orthogonal)",
          "4",
          "6"
        ],
        correct_answer: "-2",
        explanation: "A · B = (2*1) + (3*-2) + (1*2) = 2 - 6 + 2 = -2."
      },
      {
        question: "What represents the geometric locus of points in a plane whose distance to a fixed point (focus) is equal to its distance to a fixed line (directrix)?",
        options: [
          "Circle",
          "Parabola",
          "Hyperbola",
          "Ellipse with eccentricity e > 1"
        ],
        correct_answer: "Parabola",
        explanation: "By definition, a parabola is the conic section with eccentricity e = 1, where every point on the curve is equidistant from the focus and the directrix."
      },
      {
        question: "If a function f(x) is continuous on [a, b] and differentiable on (a, b), what does Rolle's Theorem guarantee if f(a) = f(b)?",
        options: [
          "f(x) must be a constant function everywhere",
          "There exists at least one point c in (a, b) such that f'(c) = 0",
          "f''(x) must be strictly positive",
          "The integral of f(x) over [a, b] equals zero"
        ],
        correct_answer: "There exists at least one point c in (a, b) such that f'(c) = 0",
        explanation: "Rolle's Theorem states that if a differentiable function has equal values at the endpoints of an interval [a, b], it must have at least one interior horizontal tangent where f'(c) = 0."
      }
    ]
  },
  {
    id: 6,
    book_id: 8,
    title: "Software Engineering: Clean Code & Architecture",
    description: "Evaluates understanding of clean code fundamentals, SOLID principles, function cohesion, and maintainable software architecture.",
    subject: "Software Engineering",
    class_name: "Class 11-College",
    duration_minutes: 15,
    total_marks: 5,
    passing_percentage: 60,
    difficulty: "MEDIUM",
    questions: [
      {
        question: "According to the Single Responsibility Principle (SRP) in SOLID design, what defines a class's responsibility?",
        options: [
          "A class should only contain one method and one instance variable",
          "A class should have one, and only one, reason to change (it should be responsible to only one actor or stakeholder)",
          "A class must never inherit from an abstract base class",
          "A class must execute in less than 100 milliseconds"
        ],
        correct_answer: "A class should have one, and only one, reason to change (it should be responsible to only one actor or stakeholder)",
        explanation: "Robert C. Martin defines SRP: 'A module should be responsible to one, and only one, actor.' Having multiple reasons to change leads to fragile code when different stakeholders request updates."
      },
      {
        question: "In clean code practices, what is the ideal rule regarding function arguments (parameters)?",
        options: [
          "Functions should always accept at least 4 arguments for maximum flexibility",
          "The ideal number of arguments is zero (niladic), followed by one (monadic), and two (dyadic); three (triadic) should be avoided when possible",
          "Boolean flag arguments are recommended to combine related actions into one function",
          "All arguments should be passed as untyped global variables"
        ],
        correct_answer: "The ideal number of arguments is zero (niladic), followed by one (monadic), and two (dyadic); three (triadic) should be avoided when possible",
        explanation: "Clean Code states that arguments make functions harder to understand, test, and maintain. Boolean flag arguments are especially discouraged because they proclaim that the function does more than one thing."
      },
      {
        question: "What is the primary danger of leaving 'dead code' (commented-out blocks of unused code) in a repository?",
        options: [
          "It significantly increases compiler compilation time by 500%",
          "Other developers fear to delete it assuming it is critical, causing the codebase to rot with stale, misleading assumptions",
          "It consumes physical hard drive space that crashes version control",
          "It forces the CPU to execute no-op instructions at runtime"
        ],
        correct_answer: "Other developers fear to delete it assuming it is critical, causing the codebase to rot with stale, misleading assumptions",
        explanation: "Version control systems (Git) preserve all history. Leaving commented-out code in source files creates confusion, fear of deletion, and visual clutter."
      },
      {
        question: "Which principle of clean unit testing is represented by the 'FIRST' acronym?",
        options: [
          "Fast, Independent, Repeatable, Self-Validating, Timely",
          "Formal, Integrated, Recursive, Synchronous, Targeted",
          "Frequent, Isolated, Redundant, Standardized, Thorough",
          "Flexible, Iterative, Robust, Simple, Traceable"
        ],
        correct_answer: "Fast, Independent, Repeatable, Self-Validating, Timely",
        explanation: "Clean unit tests must be Fast (run quickly), Independent (don't depend on each other), Repeatable (work in any environment), Self-Validating (boolean pass/fail output), and Timely (written just before or with production code)."
      },
      {
        question: "What does the 'Boy Scout Rule' prescribe for software engineers maintaining a codebase?",
        options: [
          "Only write code when wearing official team badges",
          "Always leave the campground cleaner than you found it (check in code a little cleaner than when you checked it out)",
          "Never refactor working legacy code under any circumstances",
          "Rewrite entire applications from scratch every two years"
        ],
        correct_answer: "Always leave the campground cleaner than you found it (check in code a little cleaner than when you checked it out)",
        explanation: "The Boy Scout Rule states: 'Always leave the code cleaner than you found it.' Even small improvements (better variable name, breaking up a large function) compound into high long-term code quality."
      }
    ]
  }
];

async function ensureQuizSchema() {
  // Create tables if not exist
  await query(`
    CREATE TABLE IF NOT EXISTS quizzes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(255) NOT NULL,
      description TEXT NULL,
      subject VARCHAR(100) NULL,
      class_name VARCHAR(50) NULL,
      duration_minutes INT DEFAULT 15,
      total_marks INT DEFAULT 5,
      published TINYINT DEFAULT 1,
      library_type VARCHAR(20) DEFAULT 'OFFLINE',
      digital_content_id BIGINT UNSIGNED NULL,
      time_limit INT DEFAULT 15,
      max_attempts INT DEFAULT 2,
      passing_percentage INT DEFAULT 60,
      book_id BIGINT UNSIGNED NULL,
      school_code VARCHAR(50) DEFAULT 'GLOBAL',
      status VARCHAR(20) DEFAULT 'PUBLISHED',
      difficulty VARCHAR(20) DEFAULT 'MEDIUM',
      instructions TEXT NULL,
      created_by BIGINT UNSIGNED NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `).catch(async () => {
    await query(`
      CREATE TABLE IF NOT EXISTS quizzes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT,
        subject TEXT,
        class_name TEXT,
        duration_minutes INTEGER DEFAULT 15,
        total_marks INTEGER DEFAULT 5,
        published INTEGER DEFAULT 1,
        library_type TEXT DEFAULT 'OFFLINE',
        digital_content_id INTEGER,
        time_limit INTEGER DEFAULT 15,
        max_attempts INTEGER DEFAULT 2,
        passing_percentage INTEGER DEFAULT 60,
        book_id INTEGER,
        school_code TEXT DEFAULT 'GLOBAL',
        status TEXT DEFAULT 'PUBLISHED',
        difficulty TEXT DEFAULT 'MEDIUM',
        instructions TEXT,
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `).catch(() => {});
  });

  // Ensure columns on quizzes
  const cols = [
    'subject VARCHAR(100) NULL',
    'class_name VARCHAR(50) NULL',
    'duration_minutes INT DEFAULT 15',
    'total_marks INT DEFAULT 5',
    'published TINYINT DEFAULT 1',
    'library_type VARCHAR(20) DEFAULT "OFFLINE"',
    'digital_content_id BIGINT UNSIGNED NULL',
    'time_limit INT DEFAULT 15',
    'max_attempts INT DEFAULT 2',
    'passing_percentage INT DEFAULT 60',
    'book_id BIGINT UNSIGNED NULL',
    'school_code VARCHAR(50) DEFAULT "GLOBAL"',
    'status VARCHAR(20) DEFAULT "PUBLISHED"',
    'difficulty VARCHAR(20) DEFAULT "MEDIUM"',
    'instructions TEXT NULL',
    'points_deadline DATETIME NULL',
    'created_by BIGINT UNSIGNED NULL'
  ];
  for (const col of cols) {
    await query(`ALTER TABLE quizzes ADD COLUMN ${col}`).catch(() => {});
  }

  // Create quiz_questions table if not exist
  await query(`
    CREATE TABLE IF NOT EXISTS quiz_questions (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      quiz_id BIGINT UNSIGNED NOT NULL,
      question TEXT NOT NULL,
      question_type VARCHAR(30) DEFAULT 'MCQ',
      options TEXT NOT NULL,
      correct_answer VARCHAR(255) NOT NULL,
      explanation TEXT NULL,
      marks INT DEFAULT 1,
      difficulty VARCHAR(20) DEFAULT 'MEDIUM',
      order_index INT DEFAULT 1,
      source_reference VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `).catch(async () => {
    await query(`
      CREATE TABLE IF NOT EXISTS quiz_questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quiz_id INTEGER NOT NULL,
        question TEXT NOT NULL,
        question_type TEXT DEFAULT 'MCQ',
        options TEXT NOT NULL,
        correct_answer TEXT NOT NULL,
        explanation TEXT,
        marks INTEGER DEFAULT 1,
        difficulty TEXT DEFAULT 'MEDIUM',
        order_index INTEGER DEFAULT 1,
        source_reference TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `).catch(() => {});
  });

  // Create quiz_attempts table if not exist
  await query(`
    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      quiz_id BIGINT UNSIGNED NOT NULL,
      book_id BIGINT UNSIGNED NULL,
      digital_content_id BIGINT UNSIGNED NULL,
      student_id BIGINT UNSIGNED NOT NULL,
      user_id BIGINT UNSIGNED NOT NULL,
      school_code VARCHAR(50) DEFAULT 'GLOBAL',
      library_type VARCHAR(20) NOT NULL DEFAULT 'OFFLINE',
      attempt_number INT DEFAULT 1,
      started_at DATETIME NOT NULL,
      submitted_at DATETIME NULL,
      status VARCHAR(30) DEFAULT 'IN_PROGRESS',
      score DECIMAL(5,2) DEFAULT 0,
      total_marks DECIMAL(5,2) DEFAULT 5,
      percentage DECIMAL(5,2) DEFAULT 0,
      passed TINYINT(1) DEFAULT 0,
      time_taken_seconds INT DEFAULT 0,
      is_expired_points TINYINT(1) DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `).catch(async () => {
    await query(`
      CREATE TABLE IF NOT EXISTS quiz_attempts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quiz_id INTEGER NOT NULL,
        book_id INTEGER,
        digital_content_id INTEGER,
        student_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        school_code TEXT DEFAULT 'GLOBAL',
        library_type TEXT NOT NULL DEFAULT 'OFFLINE',
        attempt_number INTEGER DEFAULT 1,
        started_at DATETIME NOT NULL,
        submitted_at DATETIME,
        status TEXT DEFAULT 'IN_PROGRESS',
        score REAL DEFAULT 0,
        total_marks REAL DEFAULT 5,
        percentage REAL DEFAULT 0,
        passed INTEGER DEFAULT 0,
        time_taken_seconds INTEGER DEFAULT 0,
        is_expired_points INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `).catch(() => {});
  });

  const attemptCols = [
    'school_code VARCHAR(50) DEFAULT "GLOBAL"',
    'submitted_at DATETIME NULL',
    'student_id BIGINT UNSIGNED NULL',
    'library_type VARCHAR(20) DEFAULT "OFFLINE"',
    'digital_content_id BIGINT UNSIGNED NULL',
    'attempt_number INT DEFAULT 1',
    'percentage DECIMAL(5,2) DEFAULT 0',
    'time_taken_seconds INT DEFAULT 0',
    'is_expired_points INT DEFAULT 0'
  ];
  for (const c of attemptCols) {
    await query(`ALTER TABLE quiz_attempts ADD COLUMN ${c}`).catch(() => {});
  }

  // Create quiz_answers table if not exist
  await query(`
    CREATE TABLE IF NOT EXISTS quiz_answers (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      attempt_id BIGINT UNSIGNED NOT NULL,
      question_id BIGINT UNSIGNED NOT NULL,
      selected_answer TEXT NOT NULL,
      is_correct TINYINT(1) DEFAULT 0,
      marks_obtained DECIMAL(5,2) DEFAULT 0,
      answered_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `).catch(async () => {
    await query(`
      CREATE TABLE IF NOT EXISTS quiz_answers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        attempt_id INTEGER NOT NULL,
        question_id INTEGER NOT NULL,
        selected_answer TEXT NOT NULL,
        is_correct INTEGER DEFAULT 0,
        marks_obtained REAL DEFAULT 0,
        answered_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `).catch(() => {});
  });
}

async function seedComprehensiveQuizzes() {
  console.log('[QUIZ SEEDER] Ensuring schema integrity...');
  await ensureQuizSchema();

  console.log('[QUIZ SEEDER] Starting comprehensive quiz seeding...');

  for (const qz of SEED_QUIZZES) {
    // 1. Check existing quiz
    const existingQz = await query(`
      SELECT id FROM quizzes WHERE id = $1 OR (book_id = $2 AND school_code = 'GLOBAL')
    `, [qz.id, qz.book_id]).catch(() => ({ rows: [] }));

    let quizId = qz.id;
    if (existingQz.rows && existingQz.rows.length > 0) {
      quizId = existingQz.rows[0].id;
      await query(`
        UPDATE quizzes
        SET title = $1, description = $2, duration_minutes = $3, total_marks = $4,
            passing_percentage = $5, difficulty = $6, status = 'PUBLISHED', book_id = $7,
            school_code = 'GLOBAL', subject = $9, class_name = $10
        WHERE id = $8
      `, [
        qz.title, qz.description, qz.duration_minutes, qz.total_marks,
        qz.passing_percentage, qz.difficulty, qz.book_id, quizId,
        qz.subject || 'General Studies', qz.class_name || 'Class 9-12'
      ]);
      console.log(`[QUIZ SEEDER] Updated Quiz #${quizId}: ${qz.title} (Subject: ${qz.subject})`);
    } else {
      await query(`
        INSERT INTO quizzes (id, book_id, title, description, duration_minutes, total_marks, passing_percentage, difficulty, status, school_code, subject, class_name)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PUBLISHED', 'GLOBAL', $9, $10)
      `, [
        qz.id, qz.book_id, qz.title, qz.description,
        qz.duration_minutes, qz.total_marks, qz.passing_percentage, qz.difficulty,
        qz.subject || 'General Studies', qz.class_name || 'Class 9-12'
      ]);
      console.log(`[QUIZ SEEDER] Created Quiz #${quizId}: ${qz.title} (Subject: ${qz.subject})`);
    }

    // 2. Clear old questions and re-insert fresh verified questions
    await query(`DELETE FROM quiz_questions WHERE quiz_id = $1`, [quizId]).catch(() => {});

    for (let i = 0; i < qz.questions.length; i++) {
      const q = qz.questions[i];
      const optsJson = JSON.stringify(q.options);
      await query(`
        INSERT INTO quiz_questions (quiz_id, question, question_type, options, correct_answer, explanation, marks, difficulty, order_index)
        VALUES ($1, $2, 'MCQ', $3, $4, $5, 1, 'MEDIUM', $6)
      `, [quizId, q.question, optsJson, q.correct_answer, q.explanation, i + 1]);
    }
    console.log(`  └─ Inserted ${qz.questions.length} verified questions for Quiz #${quizId}`);
  }

  console.log('[QUIZ SEEDER] ✅ All comprehensive quizzes and questions successfully seeded!');
}

module.exports = { seedComprehensiveQuizzes };

if (require.main === module) {
  seedComprehensiveQuizzes()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('[QUIZ SEEDER ERROR]', err);
      process.exit(1);
    });
}
