<Frame name="DIY project" w={1280} h={720} flex="col" p={48} gap={32} bg="#143F91">
  <Frame name="Workshop ⇄" w="fill" h="fill" flex="row" gap={52}>
    <Rectangle name="Shoe rack photo?" w="fill" h="fill" stroke="#FFFFF3" strokeAlign="inside" strokeWidth={12} fills={[linearGradient([['#FFE6B7', 0], ['#E7AC75', 0.55], ['#BA7853', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
    <Frame name="Build" w="fill" h="fill" flex="col" justify="center" gap={12}>
      <Text name="Material" w="fill" font="Caveat" weight={700} size={76} lineHeight="110%" color="#FFDA65">Just one board</Text>
      <Text name="Project" w="fill" font="Space Grotesk" weight={700} size={116} letterSpacing="-5%" lineHeight="105%" color="#FFFFF3">Shoe rack</Text>
      <Text name="Cost" w="fill" font="Space Grotesk" weight={700} size={152} letterSpacing="-5%" lineHeight="105%" color="#FFDA65">for $18</Text>
      <Vector name="Pencil stroke decoration?" w={390} h={22} bg="#FFDA65" d="M0 16Q128 -7 390 6Q172 7 4 22Z M96 18Q211 6 347 13Q226 12 115 22Z" />
    </Frame>
  </Frame>
  <Frame name="Ruler decoration?" w="fill" h="hug" flex="row" justify="between" items="end" bg="#FFDA65" px={16} pt={10}>
    {Array.from({ length: 41 }, (_, i) => <Rectangle name="Tick" w={4} h={i % 4 === 0 ? 36 : i % 2 === 0 ? 24 : 14} bg="#143F91" />)}
  </Frame>
</Frame>
