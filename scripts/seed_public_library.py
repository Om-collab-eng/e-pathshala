#!/usr/bin/env python3
"""
Generate multi-page public-domain / open-access PDF books (6 pages each)
and seed books, digital_content, live_courses, course_modules, and course_lessons
into library_v3.db idempotently.
"""

import os
import sqlite3
import textwrap
from datetime import datetime
from PIL import Image, ImageDraw, ImageFont

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PDF_DIR = os.path.join(BASE_DIR, "static", "digital_content")
DB_PATH = os.path.join(BASE_DIR, "library_v3.db")
os.makedirs(PDF_DIR, exist_ok=True)


def get_font(size, bold=False):
    candidates = [
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    return ImageFont.load_default()


def render_book_pdf(filename, title, author, category, accent_rgb, chapters):
    """Render a crisp 6-page PDF (Cover + TOC + 4 Chapter Pages) using Pillow."""
    W, H = 900, 1200
    pages = []

    f_cover_tag = get_font(22, bold=True)
    f_cover_title = get_font(44, bold=True)
    f_cover_author = get_font(26, bold=False)
    f_h1 = get_font(30, bold=True)
    f_h2 = get_font(22, bold=True)
    f_body = get_font(20, bold=False)
    f_small = get_font(16, bold=False)

    # Page 1: Cover Page
    cover = Image.new("RGB", (W, H), accent_rgb)
    dc = ImageDraw.Draw(cover)
    dc.rectangle([48, 48, W - 48, H - 48], outline=(255, 255, 255), width=3)
    dc.text((84, 100), f"LIBRIKA OPEN LIBRARY  •  {category.upper()}", fill=(219, 234, 254), font=f_cover_tag)

    y = 260
    for line in textwrap.wrap(title, width=24):
        dc.text((84, y), line, fill=(255, 255, 255), font=f_cover_title)
        y += 58

    dc.line([(84, y + 24), (280, y + 24)], fill=(251, 191, 36), width=5)
    dc.text((84, y + 55), f"By {author}", fill=(241, 245, 249), font=f_cover_author)
    dc.text((84, H - 120), "Public Domain / Open Educational Resource  •  Page 1 of 6", fill=(203, 213, 225), font=f_small)
    pages.append(cover)

    # Page 2: Table of Contents & Overview
    toc = Image.new("RGB", (W, H), (252, 253, 255))
    dt = ImageDraw.Draw(toc)
    dt.rectangle([0, 0, W, 16], fill=accent_rgb)
    dt.text((76, 80), "Table of Contents & Reader Guide", fill=(15, 23, 42), font=f_h1)
    dt.line([(76, 130), (W - 76, 130)], fill=(226, 232, 240), width=2)

    y = 170
    for idx, (ch_title, ch_text) in enumerate(chapters, start=1):
        dt.text((76, y), f"Chapter {idx}: {ch_title}", fill=accent_rgb, font=f_h2)
        dt.text((W - 150, y), f"Page {idx + 2}", fill=(100, 116, 139), font=f_small)
        y += 38
        preview = textwrap.wrap(ch_text, width=68)[0] + "..."
        dt.text((96, y), preview, fill=(71, 85, 105), font=f_small)
        y += 58

    dt.text((76, H - 70), f"{title}  •  Page 2 of 6", fill=(148, 163, 184), font=f_small)
    pages.append(toc)

    # Pages 3-6: Chapter Content Pages
    for idx, (ch_title, ch_text) in enumerate(chapters, start=1):
        pg = Image.new("RGB", (W, H), (255, 255, 255))
        dp = ImageDraw.Draw(pg)
        dp.rectangle([0, 0, W, 12], fill=accent_rgb)
        dp.text((76, 56), f"CHAPTER {idx}", fill=accent_rgb, font=f_small)
        dp.text((76, 88), ch_title, fill=(15, 23, 42), font=f_h1)
        dp.line([(76, 136), (W - 76, 136)], fill=(226, 232, 240), width=2)

        y = 170
        for para in ch_text.split("\n\n"):
            for line in textwrap.wrap(para.strip(), width=64):
                dp.text((76, y), line, fill=(30, 41, 59), font=f_body)
                y += 32
            y += 18

        dp.line([(76, H - 96), (W - 76, H - 96)], fill=(226, 232, 240), width=1)
        dp.text((76, H - 72), f"{title}  —  {author}", fill=(148, 163, 184), font=f_small)
        dp.text((W - 170, H - 72), f"Page {idx + 2} of 6", fill=(100, 116, 139), font=f_small)
        pages.append(pg)

    out_path = os.path.join(PDF_DIR, filename)
    pages[0].save(out_path, "PDF", resolution=100.0, save_all=True, append_images=pages[1:])
    return f"/static/digital_content/{filename}"


CATALOG_BOOKS = [
    {
        "filename": "pub_think_python.pdf",
        "title": "Think Python: How to Think Like a Computer Scientist",
        "author": "Allen B. Downey (Green Tea Press)",
        "category": "Technology",
        "subject": "Computer Science & Programming",
        "accent": (0, 86, 210),
        "description": "Open-access introduction to Python programming, algorithmic thinking, functions, recursion, and data structures.",
        "chapters": [
            ("The Way of the Program", "The single most important skill for a computer scientist is problem solving. Problem solving means the ability to formulate problems, think creatively about solutions, and express a solution clearly and accurately.\n\nA program is a sequence of instructions that specifies how to perform a computation. Whether mathematical or symbolic, every program combines input, output, math, conditional execution, and repetition."),
            ("Variables, Expressions & Statements", "A variable is a name that refers to a value. An assignment statement creates a new variable and gives it a value.\n\nChoosing meaningful variable names documents what the variable is used for. Python reserves keywords such as def, return, class, and import so the interpreter can recognize the structure of your program."),
            ("Functions & Modular Design", "In programming, a function is a named sequence of statements that performs a computation. When you define a function, you specify the name and the sequence of statements.\n\nBreaking a large program into small, reusable functions makes code easier to read, test, and debug."),
            ("Lists, Dictionaries & Iteration", "A dictionary is like a list, but more general. In a list, the indices have to be integers; in a dictionary they can be almost any immutable type.\n\nUsing hash-based dictionaries enables O(1) average lookup time, powering fast frequency counters, caches, and search indexes."),
        ],
    },
    {
        "filename": "pub_dsa_handbook.pdf",
        "title": "Data Structures & Algorithms: Visual Handbook",
        "author": "MIT OpenCourseWare / Librika Open Press",
        "category": "Technology",
        "subject": "Algorithms & Software Engineering",
        "accent": (107, 70, 193),
        "description": "Visual open handbook covering Big-O complexity, trees, graphs, sorting, and dynamic programming.",
        "chapters": [
            ("Asymptotic Complexity & Big-O", "Algorithm analysis measures how runtime and memory scale as input size n grows. Big-O notation captures the upper bound growth rate, letting engineers compare solutions independent of hardware.\n\nO(1) constant time, O(log n) binary search, O(n log n) merge sort, and O(n^2) nested loops form the core vocabulary of scalable design."),
            ("Stacks, Queues & Linked Lists", "Stacks follow Last-In First-Out (LIFO) ordering, ideal for function call frames, undo history, and expression parsing. Queues follow First-In First-Out (FIFO), driving task schedulers and breadth-first search.\n\nLinked structures allow O(1) insertions and deletions once the target node reference is known."),
            ("Trees, Heaps & Graph Traversal", "Binary search trees maintain ordered keys for logarithmic search, while priority heaps surface the minimum or maximum element in O(1) time.\n\nBreadth-First Search (BFS) finds shortest paths in unweighted graphs, whereas Depth-First Search (DFS) detects cycles and topological orderings."),
            ("Dynamic Programming Patterns", "Dynamic programming solves complex optimization problems by breaking them into overlapping subproblems and caching results via memoization or bottom-up tabulation.\n\nClassic examples include Fibonacci sequences, 0/1 Knapsack, Longest Common Subsequence, and shortest path DP."),
        ],
    },
    {
        "filename": "pub_meditations.pdf",
        "title": "Meditations (Open Annotated Edition)",
        "author": "Marcus Aurelius (Project Gutenberg)",
        "category": "Literature",
        "subject": "Philosophy & Classics",
        "accent": (30, 64, 175),
        "description": "Timeless Stoic reflections on focus, resilience, leadership, and inner calm from the public domain.",
        "chapters": [
            ("Book I: Gratitude & Character", "From my grandfather Verus I learned good morals and the government of my temper. From the reputation and remembrance of my father, modesty and a manly character.\n\nEvery habit of integrity begins by observing those who practice patience, fairness, and quiet discipline in daily life."),
            ("Book II: Morning Resolve", "Begin the morning by saying to thyself: I shall meet with the busybody, the ungrateful, arrogant, deceitful, envious, unsocial. None of them can injure me if I choose virtue.\n\nWaste no more time arguing about what a good person should be. Be one."),
            ("Book IV: The Inner Citadel", "You have power over your mind — not outside events. Realize this, and you will find strength.\n\nNowhere can a person find a quieter or more untroubled retreat than in their own soul, especially when filled with clear principles."),
            ("Book VIII: Focus on What Matters", "Do not disturb yourself by picturing your whole life at once. Ask what is unbearable in the present moment alone.\n\nPerform every action as though it were your last, free from vanity, rashness, and distraction."),
        ],
    },
    {
        "filename": "pub_art_of_war.pdf",
        "title": "The Art of War",
        "author": "Sun Tzu (Project Gutenberg)",
        "category": "Literature",
        "subject": "Strategy & Leadership",
        "accent": (180, 83, 9),
        "description": "Classic treatise on strategic planning, adaptability, and leadership principles from public archives.",
        "chapters": [
            ("Laying Plans", "Strategy is a matter of vital importance to any organization. All planning rests on five constant factors: Moral Law, Heaven, Earth, Commander, and Method.\n\nCareful calculation before action reveals where advantage lies long before execution begins."),
            ("Waging Strategy Wisely", "In all operations, speed and clarity preserve resources. Prolonged hesitation exhausts energy and morale.\n\nWise leaders value decisive focus and avoid unnecessary friction."),
            ("Strategic Attack & Adaptation", "Supreme excellence consists of solving challenges without destructive conflict. Know yourself and know your environment, and in a hundred trials you will never be at risk.\n\nJust as water shapes its course according to the ground, effective strategy adapts continuously."),
            ("Maneuvering & Opportunity", "In the midst of chaos, there is also opportunity. Let your plans be calm and focused, and move with precision when the moment arrives.\n\nPrepared teams turn complexity into clarity."),
        ],
    },
    {
        "filename": "pub_relativity.pdf",
        "title": "Relativity: The Special and General Theory",
        "author": "Albert Einstein (Project Gutenberg)",
        "category": "Science",
        "subject": "Physics & Modern Science",
        "accent": (5, 150, 105),
        "description": "Einstein's accessible public-domain explanation of space, time, simultaneity, and curved spacetime.",
        "chapters": [
            ("Physical Meaning of Geometrical Propositions", "Geometry builds on fundamental concepts such as point, straight line, and plane, which correspond to rigid measuring rods in the physical world.\n\nBy grounding abstract axioms in physical measurement, physics bridges pure mathematics and observation."),
            ("The Relativity of Simultaneity", "Events that are simultaneous with reference to a railway embankment are not simultaneous with respect to a moving train, and vice versa.\n\nEvery reference body has its own particular time; unless we specify the reference frame, a statement of time has no definite meaning."),
            ("Mass-Energy Equivalence", "If a body gives off energy E in the form of radiation, its mass diminishes by E/c^2. Energy and mass are two manifestations of the same fundamental physical quantity.\n\nEven a tiny amount of mass corresponds to an extraordinary reservoir of energy."),
            ("General Relativity & Curved Space", "Inertial mass and gravitational mass are strictly equivalent. Gravity is not a mysterious action at a distance, but the curvature of four-dimensional spacetime shaped by matter and energy.\n\nLight itself bends as it passes near massive stars."),
        ],
    },
    {
        "filename": "pub_calculus.pdf",
        "title": "Calculus Made Easy",
        "author": "Silvanus P. Thompson (Project Gutenberg)",
        "category": "Science",
        "subject": "Mathematics",
        "accent": (14, 116, 144),
        "description": "Beloved classic demystifying derivatives, integrals, and rates of change for students.",
        "chapters": [
            ("To Deliver You from Preliminary Terrors", "What one fool can do, another can. Calculus relies on two simple ideas: d means 'a little bit of', and the integral sign means 'the sum of all the little bits'.\n\nOnce these two symbols become familiar, differential and integral calculus feel natural and intuitive."),
            ("On Different Degrees of Smallness", "In everyday life, a tiny fraction of a millimeter next to a kilometer can safely be ignored. In calculus, higher-order infinitesimals vanish compared to first-order changes.\n\nUnderstanding relative scale unlocks clean differentiation."),
            ("Differentiation & Rates of Change", "The derivative dy/dx measures how fast y changes as x changes — whether velocity from position, or marginal growth in economics.\n\nApplying the power rule d(x^n)/dx = n*x^(n-1) handles polynomials effortlessly."),
            ("Integration as Accumulation", "If differentiation slices a curve into slopes, integration adds those infinitely thin slices back together to find exact areas, volumes, and total accumulation.\n\nThe Fundamental Theorem of Calculus unites both operations as exact inverses."),
        ],
    },
    {
        "filename": "pub_economics.pdf",
        "title": "Principles of Economics & Modern FinTech",
        "author": "OpenStax / Wharton Open Track",
        "category": "Business",
        "subject": "Economics & Finance",
        "accent": (180, 83, 9),
        "description": "Open-access textbook covering microeconomics, supply & demand, valuation, and digital financial markets.",
        "chapters": [
            ("Scarcity, Choice & Opportunity Cost", "Economics studies how individuals, firms, and societies allocate scarce resources. Every choice carries an opportunity cost — the value of the next best alternative foregone.\n\nMarginal analysis compares incremental benefits against incremental costs."),
            ("Supply, Demand & Market Equilibrium", "Markets coordinate millions of decisions through prices. When demand rises or supply shifts, equilibrium price and quantity adjust to clear shortages or surpluses.\n\nElasticity measures how sensitively buyers and sellers respond to price changes."),
            ("Corporate Valuation & Time Value of Money", "A rupee today is worth more than a rupee tomorrow because capital can earn a return. Discounted Cash Flow (DCF) brings future cash flows back to present value.\n\nRisk, diversification, and cost of capital guide sound investment decisions."),
            ("Digital Payments & FinTech Infrastructure", "Modern payment rails, instant settlements, and API-driven banking lower transaction costs and expand financial inclusion.\n\nTransparent risk analytics and compliance safeguard digital commerce."),
        ],
    },
    {
        "filename": "pub_upsc_polity.pdf",
        "title": "Indian Polity & Constitution Comprehensive Vault",
        "author": "Librika Exam Prep Hub",
        "category": "Exams",
        "subject": "Competitive Exams (UPSC / State PSC)",
        "accent": (220, 38, 38),
        "description": "High-yield revision book covering Constitutional Framework, Fundamental Rights, Parliament, and Federalism.",
        "chapters": [
            ("Historical Background & Preamble", "The Constitution of India draws strength from its Preamble, declaring India a Sovereign, Socialist, Secular, Democratic Republic committed to Justice, Liberty, Equality, and Fraternity.\n\nAdopted on 26 November 1949 and enforced on 26 January 1950, it is the longest written constitution in the world."),
            ("Fundamental Rights (Articles 12–35)", "Part III guarantees six Fundamental Rights: Right to Equality (14–18), Right to Freedom (19–22), Right against Exploitation (23–24), Freedom of Religion (25–28), Cultural & Educational Rights (29–30), and Constitutional Remedies (Article 32).\n\nDr. B.R. Ambedkar called Article 32 the heart and soul of the Constitution."),
            ("Parliament & Executive Structure", "India follows a parliamentary system with the President as constitutional head and the Prime Minister leading the Council of Ministers accountable to the Lok Sabha.\n\nMoney Bills require Lok Sabha passage and are certified by the Speaker under Article 110."),
            ("Federalism, Judiciary & Constitutional Bodies", "The Seventh Schedule divides powers across Union, State, and Concurrent Lists. An independent Supreme Court safeguards constitutional supremacy via judicial review.\n\nKey constitutional bodies include the Election Commission (Art. 324), CAG (Art. 148), and UPSC (Art. 315)."),
        ],
    },
]


def main():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    # Find an admin/student user id for student_id / instructor_id
    row = cur.execute("SELECT id, name FROM users ORDER BY id ASC LIMIT 1").fetchone()
    owner_id = row[0] if row else 1
    owner_name = row[1] if row else "Librika Faculty"

    created_pdfs = {}
    for b in CATALOG_BOOKS:
        pdf_url = render_book_pdf(b["filename"], b["title"], b["author"], b["category"], b["accent"], b["chapters"])
        created_pdfs[b["filename"]] = pdf_url

        # 1. Seed / Update `books` (GLOBAL)
        existing_book = cur.execute("SELECT id FROM books WHERE title = ?", (b["title"],)).fetchone()
        if existing_book:
            cur.execute(
                "UPDATE books SET file_url = ?, pages = 6, category = ?, subject = ?, description = ? WHERE id = ?",
                (pdf_url, b["category"], b["subject"], b["description"], existing_book[0]),
            )
        else:
            cur.execute(
                """INSERT INTO books (title, author, genre, total_copies, available_copies, school_code, description, subject, pages, category, book_type, language, file_url)
                   VALUES (?, ?, ?, 5, 5, 'GLOBAL', ?, ?, 6, ?, 'E-Book', 'English', ?)""",
                (b["title"], b["author"], b["category"], b["description"], b["subject"], b["category"], pdf_url),
            )

        # 2. Seed `digital_content` for GLOBAL & PERSONAL dashboards
        for sc in ("GLOBAL", "PERSONAL"):
            ex_dc = cur.execute(
                "SELECT id FROM digital_content WHERE title = ? AND school_code = ?",
                (b["title"], sc),
            ).fetchone()
            if ex_dc:
                cur.execute(
                    "UPDATE digital_content SET file_url = ?, status = 'Published', category = ?, subject = ? WHERE id = ?",
                    (pdf_url, b["category"], b["subject"], ex_dc[0]),
                )
            else:
                cur.execute(
                    """INSERT INTO digital_content (title, category, description, subject, class, tags, cover_url, file_url, student_id, school_code, status, created_at, updated_at, featured, views, downloads)
                       VALUES (?, ?, ?, ?, 'All', ?, '', ?, ?, ?, 'Published', ?, ?, 1, 120, 45)""",
                    (b["title"], b["category"], b["description"], b["subject"], b["category"], pdf_url, owner_id, sc, now, now),
                )

        # 3. Seed `personal_books` so Personal Dashboard shows books immediately too
        ex_pb = cur.execute("SELECT id FROM personal_books WHERE title = ?", (b["title"],)).fetchone()
        if not ex_pb:
            cur.execute(
                """INSERT INTO personal_books (owner_id, title, author, category, publisher, language, description, quantity, book_condition, status, created_at)
                   VALUES (?, ?, ?, ?, 'Open Public Library', 'English', ?, 1, 'New', 'Available', ?)""",
                (owner_id, b["title"], b["author"], b["category"], b["description"], now),
            )

    # 4. Seed Courses (`live_courses`, `course_modules`, `course_lessons`) linked to the PDF books
    courses_data = [
        {
            "title": "Python Programming & Algorithmic Thinking",
            "subtitle": "Master Python fundamentals, functions, and data structures with open textbooks.",
            "category": "Computer Science",
            "level": "Beginner",
            "instructor": "Prof. Allen Downey (Open Track)",
            "modules": [
                ("Module 1: Core Python Foundations", [
                    ("1.1 The Way of the Program & Variables", created_pdfs["pub_think_python.pdf"], 25),
                    ("1.2 Functions & Modular Design", created_pdfs["pub_think_python.pdf"], 30),
                ]),
                ("Module 2: Data Structures in Practice", [
                    ("2.1 Lists, Dictionaries & Complexity", created_pdfs["pub_dsa_handbook.pdf"], 35),
                ]),
            ],
        },
        {
            "title": "Data Structures, Algorithms & Problem Solving",
            "subtitle": "Visual mastery of Big-O, trees, graphs, and dynamic programming.",
            "category": "Technology",
            "level": "Intermediate",
            "instructor": "MIT OpenCourseWare Track",
            "modules": [
                ("Module 1: Complexity & Linear Structures", [
                    ("1.1 Big-O Notation & Asymptotic Bounds", created_pdfs["pub_dsa_handbook.pdf"], 30),
                    ("1.2 Stacks, Queues & Trees", created_pdfs["pub_dsa_handbook.pdf"], 40),
                ]),
                ("Module 2: Dynamic Programming", [
                    ("2.1 Memoization & Classic DP Patterns", created_pdfs["pub_dsa_handbook.pdf"], 45),
                ]),
            ],
        },
        {
            "title": "Modern Physics & Mathematical Foundations",
            "subtitle": "Explore Relativity and intuitive Calculus from classic open texts.",
            "category": "Science",
            "level": "All Levels",
            "instructor": "Global Science Faculty",
            "modules": [
                ("Module 1: Relativity & Spacetime", [
                    ("1.1 Simultaneity & Mass-Energy Equivalence", created_pdfs["pub_relativity.pdf"], 30),
                ]),
                ("Module 2: Calculus Made Intuitive", [
                    ("2.1 Derivatives & Integration Fundamentals", created_pdfs["pub_calculus.pdf"], 35),
                ]),
            ],
        },
        {
            "title": "Economics, Finance & Strategic Leadership",
            "subtitle": "Microeconomics, valuation, and timeless strategic classics.",
            "category": "Business",
            "level": "Career Track",
            "instructor": "Wharton Open Track",
            "modules": [
                ("Module 1: Economic Principles & FinTech", [
                    ("1.1 Supply, Demand & Valuation", created_pdfs["pub_economics.pdf"], 35),
                ]),
                ("Module 2: Stoic & Strategic Classics", [
                    ("2.1 Meditations & The Art of War", created_pdfs["pub_meditations.pdf"], 25),
                ]),
            ],
        },
        {
            "title": "UPSC & State PSC General Studies Vault",
            "subtitle": "High-yield Indian Polity, Fundamental Rights, and Constitutional revision.",
            "category": "Competitive Exams",
            "level": "Exam Prep",
            "instructor": "Librika Exam Prep Hub",
            "modules": [
                ("Module 1: Constitutional Framework", [
                    ("1.1 Preamble & Fundamental Rights", created_pdfs["pub_upsc_polity.pdf"], 40),
                    ("1.2 Parliament, Federalism & Judiciary", created_pdfs["pub_upsc_polity.pdf"], 40),
                ]),
            ],
        },
    ]

    for c in courses_data:
        ex_c = cur.execute("SELECT id FROM live_courses WHERE title = ?", (c["title"],)).fetchone()
        if ex_c:
            course_id = ex_c[0]
        else:
            cur.execute(
                """INSERT INTO live_courses (title, subtitle, description, instructor_id, instructor_name, category, level, price, cover_image, status, school_code, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, 0, '', 'Published', 'GLOBAL', ?)""",
                (c["title"], c["subtitle"], c["subtitle"], owner_id, c["instructor"], c["category"], c["level"], now),
            )
            course_id = cur.lastrowid

            for m_idx, (m_title, lessons) in enumerate(c["modules"], start=1):
                cur.execute(
                    "INSERT INTO course_modules (course_id, title, order_index, created_at) VALUES (?, ?, ?, ?)",
                    (course_id, m_title, m_idx, now),
                )
                mod_id = cur.lastrowid
                for l_idx, (l_title, pdf_url, dur) in enumerate(lessons, start=1):
                    cur.execute(
                        """INSERT INTO course_lessons (module_id, course_id, title, content_type, video_url, pdf_url, duration_minutes, order_index, created_at)
                           VALUES (?, ?, ?, 'pdf', '', ?, ?, ?, ?)""",
                        (mod_id, course_id, l_title, pdf_url, dur, l_idx, now),
                    )

    conn.commit()
    print("Books:", cur.execute("SELECT COUNT(*) FROM books").fetchone()[0])
    print("Digital Content:", cur.execute("SELECT COUNT(*) FROM digital_content").fetchone()[0])
    print("Personal Books:", cur.execute("SELECT COUNT(*) FROM personal_books").fetchone()[0])
    print("Live Courses:", cur.execute("SELECT COUNT(*) FROM live_courses").fetchone()[0])
    print("Course Lessons:", cur.execute("SELECT COUNT(*) FROM course_lessons").fetchone()[0])
    conn.close()


if __name__ == "__main__":
    main()
