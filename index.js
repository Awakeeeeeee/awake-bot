
require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  Events,
  EmbedBuilder
} = require("discord.js");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers
  ]
});

const commands = [
  new SlashCommandBuilder()
    .setName("verify-panel")
    .setDescription("Post the awake verification panel")
];

const challenges = new Map();

client.once(Events.ClientReady, async () => {
  console.log(`awake is online as ${client.user.tag}`);

  const rest = new REST({ version: "10" })
    .setToken(process.env.BOT_TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(
      client.user.id,
      process.env.GUILD_ID
    ),
    { body: commands.map(command => command.toJSON()) }
  );

  console.log("awake slash commands registered");
});

client.on(Events.GuildMemberAdd, async member => {
  const role = member.guild.roles.cache.get(
    process.env.UNVERIFIED_ROLE_ID
  );

  if (role) {
    await member.roles.add(role).catch(console.error);
  }

  const welcome = member.guild.channels.cache.get(
    process.env.WELCOME_CHANNEL_ID
  );

  if (welcome) {
    await welcome.send(
      `🌙 Welcome ${member} to **awake**! Head to #verify to get started.`
    );
  }
});

client.on(Events.InteractionCreate, async interaction => {
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === "verify-panel") {
      if (!interaction.memberPermissions.has("ManageGuild")) {
        return interaction.reply({
          content: "You need Manage Server permission.",
          ephemeral: true
        });
      }

      const embed = new EmbedBuilder()
        .setColor("#B9A7F5")
        .setTitle("🌙 Welcome to awake")
        .setDescription(
          "Welcome to the community!\n\n" +
          "Press the button below to begin verification. " +
          "You will need to complete a short CAPTCHA."
        )
        .setFooter({ text: "awake • Community verification" });

      const button = new ButtonBuilder()
        .setCustomId("awake_verify")
        .setLabel("Verify me")
        .setEmoji("🌙")
        .setStyle(ButtonStyle.Primary);

      return interaction.reply({
        embeds: [embed],
        components: [
          new ActionRowBuilder().addComponents(button)
        ]
      });
    }
  }

  if (interaction.isButton()) {
    if (interaction.customId === "awake_verify") {
      const unverified = interaction.guild.roles.cache.get(
        process.env.UNVERIFIED_ROLE_ID
      );

      const memberRole = interaction.guild.roles.cache.get(
        process.env.MEMBER_ROLE_ID
      );

      if (!unverified || !memberRole) {
        return interaction.reply({
          content: "Verification is temporarily unavailable. Contact staff.",
          ephemeral: true
        });
      }

      if (interaction.member.roles.cache.has(memberRole.id)) {
        return interaction.reply({
          content: "You're already verified! 🌙",
          ephemeral: true
        });
      }

      if (!interaction.member.roles.cache.has(unverified.id)) {
        return interaction.reply({
          content: "Your verification role is missing. Contact staff.",
          ephemeral: true
        });
      }

      const a = Math.floor(Math.random() * 8) + 2;
      const b = Math.floor(Math.random() * 8) + 2;
      const answer = String(a + b);

      challenges.set(interaction.user.id, {
        answer,
        expires: Date.now() + 120000,
        attempts: 0,
        guildId: interaction.guildId
      });

      const modal = new ModalBuilder()
        .setCustomId("awake_captcha")
        .setTitle("awake CAPTCHA");

      const input = new TextInputBuilder()
        .setCustomId("captcha_answer")
        .setLabel(`Security check: What is ${a} + ${b}?`)
        .setPlaceholder("Enter your answer")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(3);

      modal.addComponents(
        new ActionRowBuilder().addComponents(input)
      );

      return interaction.showModal(modal);
    }
  }

  if (interaction.isModalSubmit()) {
    if (interaction.customId === "awake_captcha") {
      const challenge = challenges.get(interaction.user.id);

      if (!challenge || challenge.guildId !== interaction.guildId) {
        return interaction.reply({
          content: "Your challenge expired. Press Verify me again.",
          ephemeral: true
        });
      }

      if (Date.now() > challenge.expires) {
        challenges.delete(interaction.user.id);
        return interaction.reply({
          content: "Challenge expired. Please try again.",
          ephemeral: true
        });
      }

      const answer = interaction.fields
        .getTextInputValue("captcha_answer")
        .trim();

      if (answer !== challenge.answer) {
        challenge.attempts++;

        if (challenge.attempts >= 3) {
          challenges.delete(interaction.user.id);
        }

        return interaction.reply({
          content: challenge.attempts >= 3
            ? "Too many incorrect attempts. Start a new challenge."
            : "Incorrect answer. Try verification again.",
          ephemeral: true
        });
      }

      challenges.delete(interaction.user.id);

      await interaction.deferReply({ ephemeral: true });

      const member = await interaction.guild.members.fetch(
        interaction.user.id
      );

      const unverified = interaction.guild.roles.cache.get(
        process.env.UNVERIFIED_ROLE_ID
      );

      const memberRole = interaction.guild.roles.cache.get(
        process.env.MEMBER_ROLE_ID
      );

      await member.roles.remove(unverified);
      await member.roles.add(memberRole);

      const logChannel = interaction.guild.channels.cache.get(
        process.env.LOG_CHANNEL_ID
      );

      if (logChannel) {
        await logChannel.send(
          `✅ ${member.user.tag} successfully verified.`
        );
      }

      return interaction.editReply(
        "🌙 Verification successful! Welcome to awake."
      );
    }
  }
});

client.login(process.env.BOT_TOKEN);
