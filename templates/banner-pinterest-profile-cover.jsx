<Frame name="Pinterest profile cover" w={800} h={450} flex="row" p={24} bg="#FFF0E6">
  <Frame name="Garden board ⇄" w="fill" h="fill" flex="row" gap={20} items="center">
    <Rectangle name="Balcony garden photo?" w="fill" h="fill" roundedTL={190} roundedBR={190}
      fills={[linearGradient([['#FFE3C1', 0], ['#F2AD96', 0.38], ['#C19593', 0.62], ['#797F55', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
    <Frame name="Profile" w="fill" h="fill" flex="col" items="center" justify="center" gap={14}>
      <Text name="Board theme?" w="fill" textAlign="center" font="Caveat" size={34} weight={600} color="#86403D">A garden in pots</Text>
      <Text name="Gardener" w="fill" textAlign="center" font="Playfair Display" size={64} weight={700} lineHeight="110%" color="#50213A">Nell Finch</Text>
      <Text name="Handle" w="fill" textAlign="center" font="Playfair Display" size={22} weight={500} color="#50213A">@nell-grows</Text>
      <Frame name="Palette decoration?" w="hug" h="hug" flex="row" gap={8} py={8}>
        <Ellipse name="Moss" w={20} h={20} bg="#797F55" />
        <Ellipse name="Apricot" w={20} h={20} bg="#F2AD96" />
        <Ellipse name="Rose" w={20} h={20} bg="#B96669" />
        <Ellipse name="Plum" w={20} h={20} bg="#50213A" />
      </Frame>
    </Frame>
  </Frame>
</Frame>
