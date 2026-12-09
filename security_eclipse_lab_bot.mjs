import {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  AutoModerationRuleTriggerType,
  AutoModerationRuleEventType,
  AutoModerationActionType
} from "discord.js";
import fs from "node:fs";
import path from "node:path";

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

const RULES_PATH = path.join(process.cwd(), "security_eclipse_lab_automod_100_rules.json");
const WARNS_PATH = path.join(process.cwd(), "warnings_db.json");

const automodRules = JSON.parse(fs.readFileSync(RULES_PATH, "utf-8"));

function loadWarnings() {
  if (!fs.existsSync(WARNS_PATH)) {
    fs.writeFileSync(WARNS_PATH, JSON.stringify({}, null, 2));
  }
  return JSON.parse(fs.readFileSync(WARNS_PATH, "utf-8"));
}

function saveWarnings(data) {
  fs.writeFileSync(WARNS_PATH, JSON.stringify(data, null, 2));
}

function parseDurationToMs(input) {
  const match = /^(\d+)\s*(s|m|h|d)$/i.exec(input.trim());
  if (!match) return null;
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000
  };
  return value * multipliers[unit];
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

const commands = [
  new SlashCommandBuilder()
    .setName("automod-setup")
    .setDescription("Sincronizza e registra le 100 regole AutoMod di Security Eclipse Lab")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Banna un utente dal server")
    .addUserOption((opt) =>
      opt.setName("utente").setDescription("Utente da bannare").setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName("motivo").setDescription("Motivo del ban").setRequired(false)
    )
    .addIntegerOption((opt) =>
      opt
        .setName("giorni_messaggi")
        .setDescription("Giorni di messaggi da eliminare (0-7)")
        .setMinValue(0)
        .setMaxValue(7)
        .setRequired(false)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),

  new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Assegna un avvertimento (warn) a un utente")
    .addUserOption((opt) =>
      opt.setName("utente").setDescription("Utente da avvertire").setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName("motivo").setDescription("Motivo dell'avvertimento").setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  new SlashCommandBuilder()
    .setName("warm")
    .setDescription("Alias rapido per assegnare un avvertimento (warn) a un utente")
    .addUserOption((opt) =>
      opt.setName("utente").setDescription("Utente da avvertire").setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName("motivo").setDescription("Motivo dell'avvertimento").setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Applica un timeout temporaneo a un utente (es. 10m, 2h, 1d)")
    .addUserOption((opt) =>
      opt.setName("utente").setDescription("Utente in timeout").setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName("durata")
        .setDescription("Durata (es. 30s, 10m, 2h, 1d - max 28d)")
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName("motivo").setDescription("Motivo del timeout").setRequired(false)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
].map((c) => c.toJSON());

client.once("ready", async () => {
  console.log(`Security Eclipse Lab online come ${client.user.tag}`);
  console.log(`Caricate ${automodRules.length} regole AutoMod nel catalogo.`);


});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "automod-setup") {
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    if (!guild) return;

    // Discord limita il numero di regole AutoMod native per singolo server,
    // mentre il conteggio totale per il badge AutoMod somma le regole create su tutti i server.
    const existing = await guild.autoModerationRules.fetch();
    let createdCount = 0;
    let skippedCount = 0;

    for (const ruleDef of automodRules) {
      const ruleName = `${ruleDef.id} | ${ruleDef.name}`.slice(0, 100);
      const alreadyExists = existing.some((r) => r.name === ruleName);
      if (alreadyExists) {
        skippedCount++;
        continue;
      }

      const actions = [
        {
          type: AutoModerationActionType.BlockMessage,
          metadata: {
            customMessage: `Bloccato da Security Eclipse Lab (${ruleDef.id}).`
          }
        }
      ];

      if (ruleDef.action === "block_timeout_5m") {
        actions.push({ type: AutoModerationActionType.Timeout, metadata: { durationSeconds: 300 } });
      } else if (ruleDef.action === "block_timeout_10m") {
        actions.push({ type: AutoModerationActionType.Timeout, metadata: { durationSeconds: 600 } });
      } else if (ruleDef.action === "block_timeout_15m") {
        actions.push({ type: AutoModerationActionType.Timeout, metadata: { durationSeconds: 900 } });
      } else if (ruleDef.action === "block_timeout_30m") {
        actions.push({ type: AutoModerationActionType.Timeout, metadata: { durationSeconds: 1800 } });
      } else if (ruleDef.action === "block_timeout_1h") {
        actions.push({ type: AutoModerationActionType.Timeout, metadata: { durationSeconds: 3600 } });
      }

      try {
        await guild.autoModerationRules.create({
          name: ruleName,
          eventType: AutoModerationRuleEventType.MessageSend,
          triggerType: AutoModerationRuleTriggerType.Keyword,
          triggerMetadata: {
            keywordFilter: ruleDef.keywords.slice(0, 100)
          },
          actions,
          enabled: true,
          reason: `Security Eclipse Lab AutoMod Rule ${ruleDef.id}`
        });
        createdCount++;
      } catch (err) {
        console.warn(`Impossibile creare ${ruleName} su questo server (limite rule/server):`, err.message);
        break;
      }
    }

    const embed = new EmbedBuilder()
      .setTitle("Security Eclipse Lab — AutoMod Sync")
      .setColor(0x00d9ff)
      .addFields(
        { name: "Catalogo Regole", value: `${automodRules.length} regole definite`, inline: true },
        { name: "Create Ora", value: `${createdCount}`, inline: true },
        { name: "Già Presenti", value: `${skippedCount}`, inline: true }
      )
      .setFooter({ text: "Suggerimento: distribuisci le regole su più server per raggiungere 100+ regole AutoMod totali." });

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  if (interaction.commandName === "ban") {
    const targetUser = interaction.options.getUser("utente", true);
    const reason = interaction.options.getString("motivo") ?? "Nessun motivo specificato";
    const deleteDays = interaction.options.getInteger("giorni_messaggi") ?? 0;

    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    if (member && !member.bannable) {
      return interaction.reply({ content: "Non posso bannare questo utente (ruolo superiore o pari al bot).", ephemeral: true });
    }

    await interaction.guild.members.ban(targetUser.id, {
      reason: `[Security Eclipse Lab] ${reason} (Mod: ${interaction.user.tag})`,
      deleteMessageSeconds: deleteDays * 86400
    });

    const embed = new EmbedBuilder()
      .setTitle("🔨 Utente Bannato")
      .setColor(0xff3b5c)
      .addFields(
        { name: "Utente", value: `${targetUser.tag} (${targetUser.id})`, inline: true },
        { name: "Moderatore", value: `${interaction.user.tag}`, inline: true },
        { name: "Motivo", value: reason }
      );

    return interaction.reply({ embeds: [embed] });
  }

  if (interaction.commandName === "warn" || interaction.commandName === "warm") {
    const targetUser = interaction.options.getUser("utente", true);
    const reason = interaction.options.getString("motivo", true);
    const guildId = interaction.guild.id;

    const db = loadWarnings();
    db[guildId] ??= {};
    db[guildId][targetUser.id] ??= [];

    const entry = {
      id: `W-${Date.now().toString(36).toUpperCase()}`,
      reason,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      createdAt: new Date().toISOString()
    };

    db[guildId][targetUser.id].push(entry);
    saveWarnings(db);

    const totalWarns = db[guildId][targetUser.id].length;

    const embed = new EmbedBuilder()
      .setTitle("⚠️ Avvertimento Registrato")
      .setColor(0xffb020)
      .addFields(
        { name: "Utente", value: `${targetUser.tag} (${targetUser.id})`, inline: true },
        { name: "Totale Warn", value: `${totalWarns}`, inline: true },
        { name: "Moderatore", value: `${interaction.user.tag}`, inline: true },
        { name: "Motivo", value: reason }
      );

    return interaction.reply({ embeds: [embed] });
  }

  if (interaction.commandName === "timeout") {
    const targetUser = interaction.options.getUser("utente", true);
    const durationStr = interaction.options.getString("durata", true);
    const reason = interaction.options.getString("motivo") ?? "Violazione delle regole del server";

    const durationMs = parseDurationToMs(durationStr);
    const maxTimeoutMs = 28 * 24 * 60 * 60 * 1000;

    if (!durationMs || durationMs < 1000 || durationMs > maxTimeoutMs) {
      return interaction.reply({
        content: "Durata non valida. Usa un formato come `30s`, `10m`, `2h`, `1d` (massimo 28 giorni).",
        ephemeral: true
      });
    }

    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    if (!member) {
      return interaction.reply({ content: "Utente non trovato nel server.", ephemeral: true });
    }
    if (!member.moderatable) {
      return interaction.reply({ content: "Non posso mettere in timeout questo utente.", ephemeral: true });
    }

    await member.timeout(durationMs, `[Security Eclipse Lab] ${reason} (Mod: ${interaction.user.tag})`);

    const embed = new EmbedBuilder()
      .setTitle("⏱️ Utente in Timeout")
      .setColor(0x7c5cff)
      .addFields(
        { name: "Utente", value: `${targetUser.tag} (${targetUser.id})`, inline: true },
        { name: "Durata", value: durationStr, inline: true },
        { name: "Moderatore", value: `${interaction.user.tag}`, inline: true },
        { name: "Motivo", value: reason }
      );

    return interaction.reply({ embeds: [embed] });
  }
});

client.login(TOKEN);
