<Frame name="Vlog day" w={1280} h={720} flex="col" p={44} gap={22} bg="#FFF5E4">
  <Frame name="Travel diary" w="fill" h="hug" flex="row" items="center" gap={32}>
    <Text name="Day" font="Caveat" size={52} weight={700} color="#A33D25">day four</Text>
    <Rectangle name="Rule" w="fill" h={2} bg="#BC7858" />
    <Text name="Date?" font="Caveat" size={42} weight={600} color="#803A27">12 April 2027</Text>
  </Frame>
  <Frame name="Snapshots" w="fill" h="fill" flex="row" gap={18}>
    <Rectangle name="Morning market" w="fill" h="fill" fills={[linearGradient([['#FBD6AF', 0], ['#D88163', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
    <Rectangle name="Temple garden" w="fill" h="fill" fills={[linearGradient([['#E1E4B8', 0], ['#79A08A', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Rectangle name="Evening walk?" w="fill" h="fill" fills={[linearGradient([['#F8B69A', 0], ['#A57282', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
  </Frame>
  <Text name="Title" w="fill" textAlign="center" font="Playfair Display" size={126} weight={800} lineHeight="112%" color="#48281E">Kyoto on ¥5,000</Text>
</Frame>
