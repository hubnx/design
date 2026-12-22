<Frame name="Storytime" w={1280} h={720} flex="col" p={60} bg="#FFCEE0">
  <Frame name="Wedding story ⇄" w="fill" h="fill" flex="row" gap={60}>
    <Frame name="Wedding snapshot?" w="fill" h="fill" flex="col" gap={14} p={24} bg="#FFFDF5">
      <Rectangle name="Wedding photo" w="fill" h="fill" fills={[radialGradient([['#FFF0D7', 0], ['#EDAAB2', 0.56], ['#B381AB', 1]])]} />
      <Text name="Caption?" w="fill" textAlign="center" font="Caveat" weight={600} size={56} lineHeight="110%" color="#73214B">the big day…</Text>
    </Frame>
    <Frame name="Confession" w="fill" h="fill" flex="col" gap={24} justify="center" items="center">
      <Frame name="Series?" w="hug" h="hug" flex="row" items="center" gap={16}>
        <Vector name="Left spark" w={36} h={48} d="M18 0Q20 22 36 24Q20 26 18 48Q16 26 0 24Q16 22 18 0Z" bg="#9A235F" />
        <Text name="Kicker" font="Caveat" weight={700} size={66} lineHeight="110%" color="#9A235F">storytime</Text>
        <Vector name="Right spark" w={36} h={48} d="M18 0Q20 22 36 24Q20 26 18 48Q16 26 0 24Q16 22 18 0Z" bg="#9A235F" />
      </Frame>
      <Text name="Story" w="fill" textAlign="center" font="Lora" weight={700} size={110} lineHeight="112%" letterSpacing="-3%" color="#440D32">I missed my own wedding</Text>
      <Vector name="Underline decoration?" w={320} h={28} d="M0 16Q140 -9 320 9L315 20Q210 10 70 23L96 13L5 28Z" bg="#D94771" />
    </Frame>
  </Frame>
</Frame>
