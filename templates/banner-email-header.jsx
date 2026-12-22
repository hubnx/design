<Frame name="Email header" w={1200} h={400} flex="col" px={48} py={30} gap={18} bg="#12342C">
  <Frame name="Edition bar" w="fill" h="hug" flex="row" justify="between" items="center" gap={16}>
    <Text name="Publication" size={18} font="Inter" weight={700} letterSpacing="8%" color="#E8C56E">HARBOR BOOKS</Text>
    <Text name="Issue?" size={18} font="Inter" weight={500} color="#D4E4DF">Issue 48 · October 17, 2027</Text>
  </Frame>
  <Rectangle name="Rule" w="fill" h={2} bg="#2B5B4F" />
  <Frame name="Masthead ⇄" w="fill" h="fill" flex="row" gap={32} items="center">
    <Frame name="Copy" w="fill" h="fill" flex="col" gap={10} justify="center">
      <Text name="Headline" w="fill" size={54} font="Lora" weight={700} lineHeight="108%" color="#FCFAF5">The Sunday Dispatch</Text>
      <Text name="Summary?" w="fill" size={21} font="Inter" weight={400} lineHeight="140%" color="#D4E4DF">Three autumn staff picks, Tuesday evening poetry readings, and an apple cake recipe.</Text>
    </Frame>
    <Rectangle name="Bookshop photo?" w="fill" h="fill" rounded={18} fills={[linearGradient([['#E8DEC8', 0], ['#B7C9BE', 0.55], ['#5B8275', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
  </Frame>
</Frame>
