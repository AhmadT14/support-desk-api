import amqp from "amqplib";
import { randomUUID } from "node:crypto";

const EXCHANGE = "demo.events";
const ROUTING_KEY = "ticket.created";
const DURABLE_QUEUE = "demo.triage.durable";

const connection = await amqp.connect({
  protocol: "amqp",
  hostname: process.env.RABBITMQ_HOST,
  port: Number(process.env.RABBITMQ_PORT ?? 5672),
  username: process.env.RABBITMQ_USERNAME,
  password: process.env.RABBITMQ_PASSWORD
});

const channel = await connection.createChannel();

await channel.assertExchange(EXCHANGE, "topic", { durable: true });

async function publish(count: number, persistent: boolean): Promise<void> {
  for (let i = 1; i <= count; i++) {
    const event = {
      id: randomUUID(),
      type: ROUTING_KEY,
      data: { subject: `Demo ticket ${String(i)}` }
    };
    channel.publish(EXCHANGE, ROUTING_KEY, Buffer.from(JSON.stringify(event)), {
      persistent
    });
    console.log(
      "published",
      event.data.subject,
      persistent ? "(persistent)" : "(non-persistent)"
    );
  }
  await channel.close();
  await connection.close();
}

async function reset(): Promise<void> {
  await channel.deleteQueue(DURABLE_QUEUE);
  console.log(`deleted ${DURABLE_QUEUE}`);
  await channel.close();
  await connection.close();
}

async function consumeTemporary(): Promise<void> {
  await channel.deleteQueue(DURABLE_QUEUE);
  const { queue } = await channel.assertQueue("", {
    exclusive: true,
    autoDelete: true
  });
  await channel.bindQueue(queue, EXCHANGE, ROUTING_KEY);
  console.log(`waiting on ${queue} (Ctrl+C to stop)`);

  await channel.consume(queue, (message) => {
    if (!message) return;
    console.log("received", message.content.toString());
    channel.ack(message);
  });
}

async function consumeDurable(): Promise<void> {
  await channel.assertQueue(DURABLE_QUEUE, { durable: true });
  await channel.bindQueue(DURABLE_QUEUE, EXCHANGE, ROUTING_KEY);
  console.log(`waiting on ${DURABLE_QUEUE} (Ctrl+C to stop)`);

  await channel.consume(DURABLE_QUEUE, (message) => {
    if (!message) return;
    console.log("received", message.content.toString());
    channel.ack(message);
  });
}

async function consumeNoAck(): Promise<void> {
  await channel.assertQueue(DURABLE_QUEUE, { durable: true });
  await channel.bindQueue(DURABLE_QUEUE, EXCHANGE, ROUTING_KEY);
  console.log(`waiting on ${DURABLE_QUEUE} with noAck (Ctrl+C to stop)`);

  await channel.consume(
    DURABLE_QUEUE,
    (message) => {
      if (!message) return;
      console.log("received", message.content.toString());
      throw new Error("handler failed on purpose");
    },
    { noAck: true }
  );
}

const [command, arg, flag] = process.argv.slice(2);

if (command === "publish") {
  await publish(Number(arg ?? 5), flag === "persistent");
} else if (command === "consume-temp") {
  await consumeTemporary();
} else if (command === "consume-durable") {
  await consumeDurable();
} else if (command === "consume-noack") {
  await consumeNoAck();
} else if (command === "reset") {
  await reset();
} else {
  console.error(
    "usage: publish [count] [persistent] | consume-temp | consume-durable | consume-noack | reset"
  );
  process.exit(1);
}
