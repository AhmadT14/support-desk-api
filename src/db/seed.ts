import { hashPassword } from "../auth/password.js";
import type {
  Category,
  Language,
  Priority,
  TicketStatus
} from "../domain/enums.js";
import { ticketCreatedEvent } from "../services/ticketService.js";
import { AppDataSource } from "./config.js";
import { AgentSkill } from "./entities/AgentSkill.js";
import { Ticket } from "./entities/Ticket.js";
import { TicketMessage } from "./entities/TicketMessage.js";
import { TriageResult } from "./entities/TriageResult.js";
import { User } from "./entities/User.js";
import { addToOutbox } from "./repositories/outboxRepository.js";

const SEED_PASSWORD = "Password123!";
const AGENT_MAX_OPEN_TICKETS = 5;
const CUSTOMER_COUNT = 5;

type Skill = [category: Category, language: Language];

const AGENT_SKILLS: Skill[][] = [
  [
    ["billing", "en"],
    ["billing", "ar"]
  ],
  [
    ["bug", "en"],
    ["how_to", "en"]
  ],
  [
    ["bug", "ar"],
    ["account_access", "ar"]
  ],
  [
    ["account_access", "en"],
    ["other", "en"]
  ],
  [
    ["feature_request", "en"],
    ["feature_request", "ar"],
    ["how_to", "ar"]
  ],
  [
    ["other", "ar"],
    ["billing", "en"],
    ["bug", "en"]
  ]
];

interface SeedAssignment {
  agent: number;
  status: Extract<TicketStatus, "assigned" | "resolved">;
  category: Category;
  priority: Priority;
  language: Language;
  agentReply?: string;
}

interface SeedTicket {
  subject: string;
  body: string;
  assignment?: SeedAssignment;
}

const TICKETS: SeedTicket[] = [
  {
    subject: "Charged twice for my subscription",
    body: "I was charged twice this month for the same plan. Please refund one of the payments.",
    assignment: {
      agent: 1,
      status: "assigned",
      category: "billing",
      priority: "high",
      language: "en"
    }
  },
  {
    subject: "Invoice shows the wrong amount",
    body: "My latest invoice is higher than the price on your pricing page. Can you check it?"
  },
  {
    subject: "Can't log in after password reset",
    body: "I reset my password but the login page still says invalid credentials. I can't use my account at all.",
    assignment: {
      agent: 4,
      status: "assigned",
      category: "account_access",
      priority: "urgent",
      language: "en"
    }
  },
  {
    subject: "Account locked",
    body: "My account got locked after a few failed attempts. How do I unlock it?"
  },
  {
    subject: "App crashes when I upload a file",
    body: "Every time I upload a PDF larger than 5 MB the app crashes with an error.",
    assignment: {
      agent: 2,
      status: "assigned",
      category: "bug",
      priority: "high",
      language: "en"
    }
  },
  {
    subject: "Export button not working",
    body: "The export to CSV button does nothing in Chrome. It works in Firefox, so I have a workaround."
  },
  {
    subject: "Please add dark mode",
    body: "It would be nice to have a dark theme in the dashboard. Just a suggestion."
  },
  {
    subject: "Feature request: bulk edit",
    body: "Please add a way to edit several items at once. Editing them one by one takes too long."
  },
  {
    subject: "How do I change my email address?",
    body: "How can I change the email on my account? You can reach me at sam.customer@example.com.",
    assignment: {
      agent: 2,
      status: "resolved",
      category: "how_to",
      priority: "low",
      language: "en",
      agentReply:
        "Go to Settings > Account > Email, enter the new address and confirm it from the email we send you."
    }
  },
  {
    subject: "Where can I download my invoices?",
    body: "Where can I find old invoices? I need them for my accountant."
  },
  {
    subject: "I think my account was hacked",
    body: "I see logins from a country I have never been to. This is a security problem, please help!!!"
  },
  {
    subject: "General feedback",
    body: "Just wanted to say the new release looks good. Nothing is broken on my side."
  },
  {
    subject: "خصم مرتين من بطاقتي",
    body: "تم خصم مبلغ الاشتراك مرتين هذا الشهر. أرجو استرجاع المبلغ الزائد."
  },
  {
    subject: "الفاتورة غير صحيحة",
    body: "الفاتورة الأخيرة فيها مبلغ أعلى من السعر المتفق عليه. أرجو المراجعة."
  },
  {
    subject: "لا أستطيع تسجيل الدخول",
    body: "نسيت كلمة المرور ولم يصلني رمز التحقق. لا أستطيع الدخول إلى حسابي.",
    assignment: {
      agent: 3,
      status: "assigned",
      category: "account_access",
      priority: "urgent",
      language: "ar"
    }
  },
  {
    subject: "حسابي مقفل",
    body: "حسابي مقفل منذ الأمس. رقمي 0599123456، أرجو التواصل معي."
  },
  {
    subject: "التطبيق لا يعمل",
    body: "يظهر خطأ عند فتح صفحة التقارير والتطبيق لا يعمل بعدها."
  },
  {
    subject: "اقتراح ميزة جديدة",
    body: "أتمنى إضافة إشعارات عبر البريد عند تحديث التذكرة."
  },
  {
    subject: "كيف أغير اللغة؟",
    body: "كيف يمكنني تغيير لغة الواجهة إلى العربية؟"
  },
  {
    subject: "استفسار عام",
    body: "هل لديكم خطة خاصة للشركات الصغيرة؟"
  }
];

class SeedError extends Error {}

async function seed(reset: boolean): Promise<void> {
  const passwordHash = await hashPassword(SEED_PASSWORD);

  await AppDataSource.transaction(async (manager) => {
    const existingUsers = await manager.count(User);

    if (existingUsers > 0) {
      if (!reset) {
        throw new SeedError(
          "The database already has users. Run `npm run seed -- --reset` to empty every table and seed again."
        );
      }

      const tables = AppDataSource.entityMetadatas
        .map((metadata) => `"${metadata.tableName}"`)
        .join(", ");
      await manager.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
    }

    await manager.save(
      manager.create(User, {
        email: "admin@example.com",
        passwordHash,
        role: "admin"
      })
    );

    const agents = await manager.save(
      AGENT_SKILLS.map((_skills, index) =>
        manager.create(User, {
          email: `agent${String(index + 1)}@example.com`,
          passwordHash,
          role: "agent",
          maxOpenTickets: AGENT_MAX_OPEN_TICKETS
        })
      )
    );

    await manager.save(
      agents.flatMap((agent, index) =>
        (AGENT_SKILLS[index] ?? []).map(([category, language]) =>
          manager.create(AgentSkill, { agentId: agent.id, category, language })
        )
      )
    );

    const customers = await manager.save(
      Array.from({ length: CUSTOMER_COUNT }, (_value, index) =>
        manager.create(User, {
          email: `customer${String(index + 1)}@example.com`,
          passwordHash,
          role: "customer"
        })
      )
    );

    for (const [index, seedTicket] of TICKETS.entries()) {
      const customer = customers[index % customers.length];
      if (!customer) {
        throw new SeedError("No customers to give tickets to");
      }

      const assignment = seedTicket.assignment;
      const agent = assignment ? agents[assignment.agent - 1] : undefined;

      const ticket = await manager.save(
        manager.create(Ticket, {
          customerId: customer.id,
          subject: seedTicket.subject,
          source: "api",
          ...(assignment && agent
            ? {
                status: assignment.status,
                assigneeId: agent.id,
                category: assignment.category,
                priority: assignment.priority,
                firstAgentReplyAt: assignment.agentReply ? new Date() : null
              }
            : {})
        })
      );

      await manager.save(
        manager.create(TicketMessage, {
          ticketId: ticket.id,
          authorId: customer.id,
          body: seedTicket.body
        })
      );

      await addToOutbox(manager, ticketCreatedEvent(ticket));

      if (!assignment || !agent) {
        continue;
      }

      await manager.save(
        manager.create(TriageResult, {
          ticketId: ticket.id,
          method: "rules",
          category: assignment.category,
          priority: assignment.priority,
          language: assignment.language,
          sentiment: "neutral",
          summary: seedTicket.subject,
          promptVersion: 1,
          latencyMs: 0
        })
      );

      if (assignment.agentReply) {
        await manager.save(
          manager.create(TicketMessage, {
            ticketId: ticket.id,
            authorId: agent.id,
            body: assignment.agentReply
          })
        );
      }
    }
  });

  console.log(
    `Seeded 1 admin, ${String(AGENT_SKILLS.length)} agents, ${String(CUSTOMER_COUNT)} customers and ${String(TICKETS.length)} tickets.`
  );
  console.log(
    `Log in as admin@example.com, agent1..6@example.com or customer1..5@example.com with the password ${SEED_PASSWORD}`
  );
}

await AppDataSource.initialize();

try {
  await seed(process.argv.includes("--reset"));
} catch (error) {
  process.exitCode = 1;

  if (error instanceof SeedError) {
    console.error(error.message);
  } else {
    console.error(error);
  }
} finally {
  await AppDataSource.destroy();
}
