<Frame name="Bake sale" w={816} h={1056} flex="col" p={56} gap={28} bg="#FBF5EC">
  <Frame name="Header" w="fill" h="hug" flex="col" gap={10}>
    <Text name="Kicker?" w="fill" size={32} font="Caveat" weight={700} color="#9A3412">Fresh from the oven</Text>
    <Text name="Headline" w="fill" size={76} font="Playfair Display" weight={700} lineHeight="100%" color="#2D160A">Saturday Bake Sale</Text>
  </Frame>
  <Rectangle name="Picture?" w="fill" h="fill" rounded={24} fills={[linearGradient([['#FDE68A', 0], ['#F59E0B', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
  <Frame name="Details ⇄" w="fill" h="hug" flex="row" gap={24} items="stretch">
    <Frame name="Menu?" w="fill" h="hug" flex="col" p={24} gap={10} rounded={18} bg="#F2E2CC" justify="center">
      <Text name="Menu heading" w="fill" size={24} font="Playfair Display" weight={700} color="#2D160A">On the table</Text>
      <Text name="Menu list" w="fill" size={20} font="DM Sans" weight={500} lineHeight="145%" color="#4A2511">Sourdough loaves · $6{"\n"}Brown butter cookies · $3{"\n"}Apple hand pies · $4</Text>
    </Frame>
    <Frame name="Schedule" w="fill" h="hug" flex="col" p={24} gap={10} rounded={18} bg="#F2E2CC" justify="center">
      <Text name="When" w="fill" size={28} font="DM Sans" weight={700} color="#2D160A">May 16 · 9 am–1 pm</Text>
      <Text name="Where" w="fill" size={22} font="DM Sans" weight={500} color="#4A2511">Maple Grove School Yard</Text>
      <Text name="Address?" w="fill" size={18} font="DM Sans" weight={400} color="#7C2D12">412 Cedar Ave · Cash or card</Text>
    </Frame>
  </Frame>
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" py={18} px={28} rounded={16} bg="#2D160A">
    <Text name="Cause?" size={20} font="DM Sans" weight={500} color="#FBF5EC">Proceeds fund the fourth-grade garden</Text>
    <Text name="Entry" size={20} font="DM Sans" weight={700} color="#FDE68A">Free entry</Text>
  </Frame>
</Frame>
