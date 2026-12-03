// scripts/seed-demo.ts
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import fs from "fs";
import path from "path";
import { eq, sql } from "drizzle-orm";
import { createClient } from "@supabase/supabase-js";
import { db } from "../src/db";
import * as schema from "../src/db/schema";
import { DEMO_STUDENT_ACCOUNTS } from "../src/config/demo-accounts";

// Guard against accidental execution in production environment
if (process.env.NODE_ENV === "production") {
  console.error("❌ Seeding demo data is strictly disabled in production environment!");
  process.exit(1);
}

interface DemoBookDefinition {
  title: string;
  subtitle?: string;
  authorName: string;
  categoryName: string;
  categorySlug: string;
  publisherName: string;
  isbn: string;
  publishYear?: number;
  pages?: number;
  language: string;
  description: string;
  coverImageUrl?: string;
  callNumber: string;
  shelfLocation: string;
  copyCount: number;
}

const DEMO_BOOKS: DemoBookDefinition[] = [
  // ─────────────────────────────────────────────────────────────
  // A. Nepali Literature – 5 Books
  // ─────────────────────────────────────────────────────────────
  {
    title: "Muna Madan",
    subtitle: "A Musical Journey of Love and Separation",
    authorName: "Laxmi Prasad Devkota",
    categoryName: "Nepali Literature",
    categorySlug: "nepali-literature",
    publisherName: "Ratna Pustak Bhandar",
    isbn: "9789994626885",
    publishYear: 1955,
    pages: 96,
    language: "Nepali",
    description:
      "A timeless episodic narrative poem written in the Jhyaure folk meter. It portrays Madan's journey to Lhasa to earn money for his family and the tragic fate of his loving wife Muna in Kathmandu, embodying timeless moral reflections on humanity and duty.",
    coverImageUrl: "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500&auto=format&fit=crop&q=80",
    callNumber: "PK2598.D48 M8 1955",
    shelfLocation: "Nepali Stacks - Shelf N1",
    copyCount: 4,
  },
  {
    title: "Shirishko Phool",
    subtitle: "The Blue Mimosa",
    authorName: "Parijat",
    categoryName: "Nepali Novel",
    categorySlug: "nepali-novel",
    publisherName: "Sajha Prakashan",
    isbn: "9789994315289",
    publishYear: 1964,
    pages: 120,
    language: "Nepali",
    description:
      "Madan Puraskar-winning existentialist novel by Parijat. Narrated through the disillusionment of war veteran Suyog Bir, exploring philosophical angst, isolation, and unrequited infatuation with the enigmatic Sakambari.",
    coverImageUrl: "https://images.unsplash.com/photo-1476275466078-4007374efbbe?w=500&auto=format&fit=crop&q=80",
    callNumber: "PK2598.P37 S5 1964",
    shelfLocation: "Nepali Stacks - Shelf N2",
    copyCount: 4,
  },
  {
    title: "Palpasa Café",
    subtitle: "A Novel of the Nepali Conflict",
    authorName: "Narayan Wagle",
    categoryName: "Nepali Fiction",
    categorySlug: "nepali-fiction",
    publisherName: "Publication Nepalaya",
    isbn: "9789993067026",
    publishYear: 2005,
    pages: 246,
    language: "Nepali",
    description:
      "A poignant novel capturing the devastating human consequences of Nepal's civil conflict. Follows Drishya, an artist traveling the rugged countryside, and his encounter with Palpasa amid unrest and longing.",
    coverImageUrl: "https://images.unsplash.com/photo-1512820790803-83ca734da794?w=500&auto=format&fit=crop&q=80",
    callNumber: "PK2598.W34 P3 2005",
    shelfLocation: "Nepali Stacks - Shelf N3",
    copyCount: 5,
  },
  {
    title: "Karnali Blues",
    subtitle: "An Ode to Fatherhood and Growing Up",
    authorName: "Buddhisagar",
    categoryName: "Nepali Novel",
    categorySlug: "nepali-novel",
    publisherName: "FinePrint",
    isbn: "9789994448252",
    publishYear: 2010,
    pages: 440,
    language: "Nepali",
    description:
      "A moving semi-autobiographical novel depicting the deep bond between Brisha Bahadur and his father over decades in Far-Western Nepal, written with evocative lyricism and emotional realism.",
    coverImageUrl: "https://images.unsplash.com/photo-1516979187457-637abb4f9353?w=500&auto=format&fit=crop&q=80",
    callNumber: "PK2598.B83 K3 2010",
    shelfLocation: "Nepali Stacks - Shelf N4",
    copyCount: 5,
  },
  {
    title: "Seto Dharti",
    subtitle: "White Earth",
    authorName: "Amar Neupane",
    categoryName: "Nepali Literature",
    categorySlug: "nepali-literature",
    publisherName: "FinePrint",
    isbn: "9789994220671",
    publishYear: 2012,
    pages: 392,
    language: "Nepali",
    description:
      "Madan Puraskar-winning poignant novel recounting the life of Tara, married as a child and widowed at age nine, navigating social ostracization and resilience in twentieth-century rural Nepal.",
    coverImageUrl: "https://images.unsplash.com/photo-1497633762265-9d179a990aa6?w=500&auto=format&fit=crop&q=80",
    callNumber: "PK2598.N48 S4 2012",
    shelfLocation: "Nepali Stacks - Shelf N5",
    copyCount: 4,
  },

  // ─────────────────────────────────────────────────────────────
  // B. English Literature & Poetry – 15 Books
  // ─────────────────────────────────────────────────────────────
  {
    title: "Pride and Prejudice",
    subtitle: "A Novel of Manners",
    authorName: "Jane Austen",
    categoryName: "Classic Literature",
    categorySlug: "classic-literature",
    publisherName: "Penguin Classics",
    isbn: "9780141439518",
    publishYear: 1813,
    pages: 448,
    language: "English",
    description:
      "Jane Austen's celebrated romantic masterpiece tracing Elizabeth Bennet's turbulent relationship with the proud, aristocratic Fitzwilliam Darcy, dissecting class, marriage, and misunderstandings.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780141439518-L.jpg",
    callNumber: "PR4034 .P7 1813",
    shelfLocation: "Classics - Stack C1",
    copyCount: 5,
  },
  {
    title: "Jane Eyre",
    subtitle: "An Autobiography",
    authorName: "Charlotte Brontë",
    categoryName: "Classic Literature",
    categorySlug: "classic-literature",
    publisherName: "Penguin Classics",
    isbn: "9780141441146",
    publishYear: 1847,
    pages: 532,
    language: "English",
    description:
      "Charlotte Brontë's revolutionary Bildungsroman following the resilient orphan Jane Eyre as she gains independence, confronts morality and gothic secrets at Thornfield Hall, and finds passionate love.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780141441146-L.jpg",
    callNumber: "PR4167 .J3 1847",
    shelfLocation: "Classics - Stack C2",
    copyCount: 4,
  },
  {
    title: "The Great Gatsby",
    subtitle: "The Definitive F. Scott Fitzgerald Classic",
    authorName: "F. Scott Fitzgerald",
    categoryName: "Fiction",
    categorySlug: "fiction",
    publisherName: "Scribner",
    isbn: "9780743273565",
    publishYear: 1925,
    pages: 180,
    language: "English",
    description:
      "The quintessential portrait of the Jazz Age, recounting Jay Gatsby's obsessive pursuit of Daisy Buchanan across opulent Long Island estates, deconstructing the tragedy of the American Dream.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780743273565-L.jpg",
    callNumber: "PS3511.I9 G7 1925",
    shelfLocation: "Fiction - Stack F1",
    copyCount: 5,
  },
  {
    title: "To Kill a Mockingbird",
    subtitle: "Pulitzer Prize-Winning Masterpiece",
    authorName: "Harper Lee",
    categoryName: "Fiction",
    categorySlug: "fiction",
    publisherName: "HarperCollins",
    isbn: "9780061120084",
    publishYear: 1960,
    pages: 336,
    language: "English",
    description:
      "Set in the Depression-era American South, Harper Lee's Pulitzer Prize-winning novel explores racial injustice, moral conscience, and empathy through the innocent perspective of young Scout Finch.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780061120084-L.jpg",
    callNumber: "PS3562.E353 T6 1960",
    shelfLocation: "Fiction - Stack F2",
    copyCount: 4,
  },
  {
    title: "1984",
    subtitle: "A Dystopian Vision of Totalitarian Control",
    authorName: "George Orwell",
    categoryName: "Dystopian Fiction",
    categorySlug: "dystopian-fiction",
    publisherName: "Signet Classic",
    isbn: "9780451524935",
    publishYear: 1949,
    pages: 328,
    language: "English",
    description:
      "George Orwell's haunting dystopian prophecy about Oceania under the omnipresent eye of Big Brother, exploring state surveillance, doublethink, propaganda, and individual rebellion through Winston Smith.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780451524935-L.jpg",
    callNumber: "PR6029.R8 N5 1949",
    shelfLocation: "Fiction - Stack F3",
    copyCount: 5,
  },
  {
    title: "Animal Farm",
    subtitle: "A Fairy Story",
    authorName: "George Orwell",
    categoryName: "Political Fiction",
    categorySlug: "political-fiction",
    publisherName: "Signet Classic",
    isbn: "9780451526342",
    publishYear: 1945,
    pages: 144,
    language: "English",
    description:
      "A brilliant political allegory and biting satire tracing the rebellion of farm animals against their human owner, illustrating how idealism can be corrupted into tyranny under tyrannical pig leadership.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780451526342-L.jpg",
    callNumber: "PR6029.R8 A6 1945",
    shelfLocation: "Fiction - Stack F4",
    copyCount: 4,
  },
  {
    title: "The Old Man and the Sea",
    subtitle: "Nobel Prize in Literature Selection",
    authorName: "Ernest Hemingway",
    categoryName: "Fiction",
    categorySlug: "fiction",
    publisherName: "Scribner",
    isbn: "9780684830490",
    publishYear: 1952,
    pages: 128,
    language: "English",
    description:
      "Hemingway's concise, Pulitzer-winning heroic novella capturing the epic eighty-four-day duel between the aging Cuban fisherman Santiago and a giant marlin far out in the Gulf Stream.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780684830490-L.jpg",
    callNumber: "PS3515.E37 O4 1952",
    shelfLocation: "Fiction - Stack F5",
    copyCount: 4,
  },
  {
    title: "The Alchemist",
    subtitle: "A Fable About Following Your Dream",
    authorName: "Paulo Coelho",
    categoryName: "Fiction",
    categorySlug: "fiction",
    publisherName: "HarperCollins",
    isbn: "9780061122415",
    publishYear: 1988,
    pages: 208,
    language: "English",
    description:
      "The internationally acclaimed philosophical journey of Santiago, an Andalusian shepherd boy who embarks across North Africa toward the Egyptian pyramids in search of his Personal Legend.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780061122415-L.jpg",
    callNumber: "PQ9698.13.O45 A4 1988",
    shelfLocation: "Fiction - Stack F6",
    copyCount: 5,
  },
  {
    title: "Hamlet",
    subtitle: "The Tragedy of Hamlet, Prince of Denmark",
    authorName: "William Shakespeare",
    categoryName: "Drama",
    categorySlug: "drama",
    publisherName: "Simon & Schuster",
    isbn: "9780743477123",
    publishYear: 1603,
    pages: 342,
    language: "English",
    description:
      "Shakespeare's iconic philosophical tragedy dramatizing the melancholy Prince Hamlet's existential crisis, feigned madness, and quest for vengeance against his uncle Claudius in the court of Elsinore.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780743477123-L.jpg",
    callNumber: "PR2807 .A2 1603",
    shelfLocation: "Drama - Stack D1",
    copyCount: 4,
  },
  {
    title: "The Odyssey",
    subtitle: "The Landmark Epic of Adventure",
    authorName: "Homer",
    categoryName: "Epic Poetry",
    categorySlug: "epic-poetry",
    publisherName: "Penguin Classics",
    isbn: "9780140449112",
    publishYear: 1996,
    pages: 560,
    language: "English",
    description:
      "Robert Fagles' acclaimed translation of Homer's immortal Greek epic poem charting Odysseus's peril-fraught ten-year homecoming to Ithaca after the fall of Troy and his reunion with Penelope.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780140449112-L.jpg",
    callNumber: "PA4022 .A2 1996",
    shelfLocation: "Poetry - Stack P1",
    copyCount: 4,
  },
  {
    title: "Leaves of Grass",
    subtitle: 'The "Deathbed" Edition',
    authorName: "Walt Whitman",
    categoryName: "Poetry",
    categorySlug: "poetry",
    publisherName: "Penguin Classics",
    isbn: "9780143039275",
    publishYear: 1855,
    pages: 608,
    language: "English",
    description:
      "Walt Whitman's groundbreaking celebration of democracy, nature, transcendentalism, and the human spirit, featuring 'Song of Myself' and revolutionary free-verse American poetry.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780143039275-L.jpg",
    callNumber: "PS3201 1855",
    shelfLocation: "Poetry - Stack P2",
    copyCount: 3,
  },
  {
    title: "Songs of Innocence and of Experience",
    subtitle: "Showing the Two Contrary States of the Human Soul",
    authorName: "William Blake",
    categoryName: "Poetry",
    categorySlug: "poetry",
    publisherName: "Penguin Classics",
    isbn: "9780140449280",
    publishYear: 1794,
    pages: 144,
    language: "English",
    description:
      "William Blake's paired visionary collections contrasting the pristine innocence of pastoral childhood with the industrialized, fallen realities of social experience and injustice.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780140449280-L.jpg",
    callNumber: "PR4144 .S6 1794",
    shelfLocation: "Poetry - Stack P3",
    copyCount: 3,
  },
  {
    title: "The Raven and Other Poems",
    subtitle: "Complete Poems of Edgar Allan Poe",
    authorName: "Edgar Allan Poe",
    categoryName: "Poetry",
    categorySlug: "poetry",
    publisherName: "Penguin Classics",
    isbn: "9780140427247",
    publishYear: 1845,
    pages: 160,
    language: "English",
    description:
      "A dark, atmospheric collection of Poe's finest Gothic and romantic verse, including 'The Raven', 'Annabel Lee', and 'Lenore', exploring grief, beauty, and supernatural melancholy.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780140427247-L.jpg",
    callNumber: "PS2605 .A1 1845",
    shelfLocation: "Poetry - Stack P4",
    copyCount: 3,
  },
  {
    title: "Selected Poems",
    subtitle: "The Essential Emily Dickinson",
    authorName: "Emily Dickinson",
    categoryName: "Poetry",
    categorySlug: "poetry",
    publisherName: "Penguin Classics",
    isbn: "9780143030732",
    publishYear: 1890,
    pages: 256,
    language: "English",
    description:
      "An authoritative selection of Emily Dickinson's enigmatic, innovative short poems, examining nature, faith, mortality, and ecstatic interior experience with astonishing brevity and original meter.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780143030732-L.jpg",
    callNumber: "PS1541 .A6 1890",
    shelfLocation: "Poetry - Stack P5",
    copyCount: 3,
  },
  {
    title: "The Waste Land",
    subtitle: "And Other Poems",
    authorName: "T. S. Eliot",
    categoryName: "Modern Poetry",
    categorySlug: "modern-poetry",
    publisherName: "Penguin Classics",
    isbn: "9780143034522",
    publishYear: 1922,
    pages: 112,
    language: "English",
    description:
      "T.S. Eliot's central modernist poetic achievement, reflecting on post-World War I European cultural fragmentation, mythic renewal, and spiritual longing through dense allusions and polyphonic voices.",
    coverImageUrl: "https://covers.openlibrary.org/b/isbn/9780143034522-L.jpg",
    callNumber: "PS3509.L43 W3 1922",
    shelfLocation: "Poetry - Stack P6",
    copyCount: 3,
  },
];

async function seedCatalogue() {
  console.log("📚 Checking and seeding 20 sample books...");
  let booksInsertedCount = 0;
  let booksUpdatedCount = 0;
  let totalCopiesCreated = 0;

  for (const b of DEMO_BOOKS) {
    // 1. Ensure Category
    let category = await db.query.categories.findFirst({
      where: eq(schema.categories.slug, b.categorySlug),
    });
    if (!category) {
      const [newCat] = await db
        .insert(schema.categories)
        .values({
          name: b.categoryName,
          slug: b.categorySlug,
          description: `Books in ${b.categoryName}`,
        })
        .onConflictDoNothing()
        .returning();
      category = newCat ?? (await db.query.categories.findFirst({
        where: eq(schema.categories.slug, b.categorySlug),
      }));
    }

    // 2. Ensure Publisher
    let publisher = await db.query.publishers.findFirst({
      where: eq(schema.publishers.name, b.publisherName),
    });
    if (!publisher) {
      const [newPub] = await db
        .insert(schema.publishers)
        .values({
          name: b.publisherName,
        })
        .onConflictDoNothing()
        .returning();
      publisher = newPub ?? (await db.query.publishers.findFirst({
        where: eq(schema.publishers.name, b.publisherName),
      }));
    }

    // 3. Ensure Author
    let author = await db.query.authors.findFirst({
      where: eq(schema.authors.name, b.authorName),
    });
    if (!author) {
      const [newAuthor] = await db
        .insert(schema.authors)
        .values({
          name: b.authorName,
          bio: `Distinguished author of ${b.title}.`,
        })
        .returning();
      author = newAuthor;
    }

    // 4. Ensure Book Record (idempotent by ISBN)
    let book = await db.query.books.findFirst({
      where: eq(schema.books.isbn, b.isbn),
    });

    if (!book) {
      const [insertedBook] = await db
        .insert(schema.books)
        .values({
          title: b.title,
          subtitle: b.subtitle ?? null,
          isbn: b.isbn,
          description: b.description,
          coverImageUrl: b.coverImageUrl ?? null,
          publishYear: b.publishYear ?? null,
          pages: b.pages ?? null,
          language: b.language,
          categoryId: category?.id ?? null,
          publisherId: publisher?.id ?? null,
          callNumber: b.callNumber,
          totalCopies: b.copyCount,
          availableCopies: b.copyCount,
        })
        .returning();
      book = insertedBook;
      booksInsertedCount++;
      console.log(`  + [Inserted Book] "${b.title}" (${b.isbn})`);
    } else {
      // Update metadata to ensure all details and categories match
      await db
        .update(schema.books)
        .set({
          title: b.title,
          subtitle: b.subtitle ?? book.subtitle,
          description: b.description,
          coverImageUrl: b.coverImageUrl ?? book.coverImageUrl,
          publishYear: b.publishYear ?? book.publishYear,
          pages: b.pages ?? book.pages,
          language: b.language,
          categoryId: category?.id ?? book.categoryId,
          publisherId: publisher?.id ?? book.publisherId,
          callNumber: b.callNumber ?? book.callNumber,
          updatedAt: new Date(),
        })
        .where(eq(schema.books.id, book.id));
      booksUpdatedCount++;
      console.log(`  ~ [Preserved/Updated Book] "${b.title}" (${b.isbn})`);
    }

    // 5. Link Book Author in Junction Table
    if (author && book) {
      const existingLink = await db.query.bookAuthors.findFirst({
        where: (ba, { and, eq }) => and(eq(ba.bookId, book.id), eq(ba.authorId, author.id)),
      });
      if (!existingLink) {
        await db
          .insert(schema.bookAuthors)
          .values({
            bookId: book.id,
            authorId: author.id,
          })
          .onConflictDoNothing();
      }
    }

    // 6. Ensure Physical Copies
    const existingCopies = await db.query.bookCopies.findMany({
      where: eq(schema.bookCopies.bookId, book.id),
    });

    const neededCopies = b.copyCount - existingCopies.length;
    if (neededCopies > 0) {
      const cleanIsbn = b.isbn.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      for (let i = 0; i < neededCopies; i++) {
        const copyIndex = existingCopies.length + i + 1;
        const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
        const barcode = `BC-${cleanIsbn}-${copyIndex}-${randomSuffix}`;

        await db
          .insert(schema.bookCopies)
          .values({
            bookId: book.id,
            barcode,
            shelfLocation: b.shelfLocation,
            status: "available",
            conditionNotes: "Standard catalogue copy in pristine condition.",
          })
          .onConflictDoNothing();
        totalCopiesCreated++;
      }
    }

    // Synchronize total and available counts
    const allCopies = await db.query.bookCopies.findMany({
      where: eq(schema.bookCopies.bookId, book.id),
    });
    const availableCount = allCopies.filter((c) => c.status === "available").length;

    await db
      .update(schema.books)
      .set({
        totalCopies: allCopies.length,
        availableCopies: availableCount,
      })
      .where(eq(schema.books.id, book.id));
  }

  console.log(
    `✅ Catalogue seeding completed: ${booksInsertedCount} added, ${booksUpdatedCount} updated/synced, ${totalCopiesCreated} new physical copies created.`
  );
}

async function seedStudentAccounts() {
  console.log("👤 Provisioning 10 demo student accounts...");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    console.error("❌ NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing from environment!");
    process.exit(1);
  }

  const adminSupabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let createdAuthCount = 0;
  let linkedProfileCount = 0;

  for (const acct of DEMO_STUDENT_ACCOUNTS) {
    let authUserId: string = "";

    try {
      // 1. Check or Create in Supabase Auth
      const { data: authData, error: authError } = await adminSupabase.auth.admin.createUser({
        email: acct.email,
        password: acct.password,
        email_confirm: true,
        user_metadata: {
          full_name: acct.fullName,
          member_code: acct.memberCode,
        },
      });

      if (authData?.user) {
        authUserId = authData.user.id;
        createdAuthCount++;
        console.log(`  + [Supabase Auth Created] ${acct.email} (ID: ${authUserId})`);
      } else if (authError) {
        // Look up existing user by email
        const { data: listData } = await adminSupabase.auth.admin.listUsers();
        const existing = listData?.users?.find(
          (u) => u.email?.toLowerCase() === acct.email.toLowerCase()
        );
        if (existing) {
          authUserId = existing.id;
          // Ensure password and email_confirm are current
          await adminSupabase.auth.admin.updateUserById(existing.id, {
            password: acct.password,
            email_confirm: true,
            user_metadata: {
              full_name: acct.fullName,
              member_code: acct.memberCode,
            },
          });
          console.log(`  ~ [Supabase Auth Synced] ${acct.email} (ID: ${authUserId})`);
        } else {
          console.error(`  ❌ Failed to create Supabase user ${acct.email}:`, authError.message);
          continue;
        }
      }
    } catch (err: any) {
      console.error(`  ❌ Error configuring Supabase Auth for ${acct.email}:`, err.message);
      continue;
    }

    if (!authUserId) {
      console.warn(`  ⚠️ Skipped database sync for ${acct.email} due to missing authUserId.`);
      continue;
    }

    // 2. Link with PostgreSQL users profile
    const existingDbUser = await db.query.users.findFirst({
      where: eq(schema.users.email, acct.email),
    });

    if (!existingDbUser) {
      await db.insert(schema.users).values({
        supabaseAuthId: authUserId,
        email: acct.email,
        fullName: acct.fullName,
        memberCode: acct.memberCode,
        phone: acct.phone,
        role: "student",
        status: "active",
        department: acct.department,
        gradeClass: acct.gradeClass,
      });
      linkedProfileCount++;
      console.log(`  + [LMS User Profile Created] ${acct.fullName} (${acct.memberCode})`);
    } else {
      await db
        .update(schema.users)
        .set({
          supabaseAuthId: authUserId,
          fullName: acct.fullName,
          memberCode: acct.memberCode,
          phone: acct.phone,
          role: "student",
          status: "active",
          department: acct.department,
          gradeClass: acct.gradeClass,
          updatedAt: new Date(),
        })
        .where(eq(schema.users.id, existingDbUser.id));
      console.log(`  ~ [LMS User Profile Updated] ${acct.fullName} (${acct.memberCode})`);
    }
  }

  console.log(
    `✅ Student accounts setup complete: ${createdAuthCount} new auth accounts, ${linkedProfileCount} new LMS profiles.`
  );
}

function writeDemoCredentialsFile() {
  const credFilePath = path.join(process.cwd(), "DEMO_CREDENTIALS.md");
  console.log(`📄 Generating local credentials file at ${credFilePath}...`);

  const rows = DEMO_STUDENT_ACCOUNTS.map(
    (a, i) =>
      `| ${i + 1} | \`${a.email}\` | \`${a.password}\` | **${a.fullName}** | \`${a.memberCode}\` | ${a.gradeClass} | ${a.department} | ${a.phone} |`
  ).join("\n");

  const markdownContent = `# 🎓 Library Management System – Demo Student Credentials

This file is automatically generated for academic demonstration and testing purposes.
**Confidential:** Excluded from git repository. Do not share publicly or commit to version control.

### Demo Student Accounts (10 Accounts)

| # | Email Address | Password | Full Name | Student / Member ID | Class / Grade | Department | Contact Phone |
|---|---------------|----------|-----------|----------------------|---------------|------------|---------------|
${rows}

---

### Quick Login Instructions

1. Start the local server:
   \`\`\`bash
   npm run dev
   \`\`\`
2. Navigate to \`http://localhost:3000/login\`.
3. Sign in using any of the email addresses above with the temporary demo password:
   \`\`\`
   LmsDemo#2026
   \`\`\`
4. Explore student capabilities:
   - Browse the populated 20-book catalogue at \`/catalogue\`
   - Check out borrowing privileges at \`/my-loans\`
   - Search books by title, author, or category
   - Reserve available or checked-out titles

*Generated at: ${new Date().toISOString()}*
`;

  fs.writeFileSync(credFilePath, markdownContent, "utf8");
  console.log("✅ DEMO_CREDENTIALS.md successfully written.");
}

async function main() {
  console.log("🚀 ========================================================");
  console.log("   EduLibrary Academic Demonstration Data Seeder");
  console.log("   (20 Books Catalogue + 10 Verified Student Accounts)");
  console.log("========================================================\n");

  try {
    await seedCatalogue();
    console.log("");
    await seedStudentAccounts();
    console.log("");
    writeDemoCredentialsFile();

    console.log("\n🎉 All demo data successfully provisioned and synchronized!");
    process.exit(0);
  } catch (error) {
    console.error("\n❌ Fatal error during demo seeding execution:", error);
    process.exit(1);
  }
}

main();
