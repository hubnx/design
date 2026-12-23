<Frame name="Book fair poster ⇄" w={1056} h={1632} flex="col" p={64} gap={40} bg="#521D35">
  <Frame name="Open book?" flex="row" w="fill" h="fill" gap={10}>
    <Rectangle name="Bookstall photo?" w="fill" h="fill" roundedTR={160} roundedBL={160} fills={[linearGradient([['#FFE4BB', 0], ['#F3AAA5', 0.6], ['#C67483', 1]])]} />
    <Rectangle name="Reader photo?" w="fill" h="fill" roundedTL={160} roundedBR={160} fills={[linearGradient([['#C67483', 0], ['#F3AAA5', 0.4], ['#FFE4BB', 1]])]} />
  </Frame>
  <Frame name="Title page" flex="col" w="fill" h="hug" gap={32} justify="center">
    <Frame name="Title" flex="col" w="fill" h="hug" gap={8}>
      <Text name="Library" w="fill" textAlign="center" font="DM Sans" weight={700} size={30} letterSpacing="16%" color="#F3AAA5">ELM STREET LIBRARY</Text>
      <Text name="Event" w="fill" textAlign="center" font="Playfair Display" weight={600} size={180} lineHeight="110%" color="#FFEBD1">Book Fair</Text>
      <Text name="Tagline?" w="fill" textAlign="center" font="Playfair Display" italic size={42} color="#FFEBD1">Give an old story a new home.</Text>
    </Frame>
    <Rectangle name="Rule?" w="fill" h={2} bg="#F3AAA5" />
    <Frame name="Visit" flex="col" w="fill" h="hug" gap={10}>
      <Text name="Hours" w="fill" textAlign="center" font="DM Sans" weight={700} size={42} color="#FFEBD1">Saturday, April 24 · 10 am–4 pm</Text>
      <Text name="Location" w="fill" textAlign="center" font="DM Sans" size={32} color="#FFEBD1">Reading room · 28 Fable St, Concord</Text>
      <Text name="Admission" w="fill" textAlign="center" font="DM Sans" weight={700} size={32} color="#F3AAA5">Free entry · Used books from $2</Text>
    </Frame>
  </Frame>
</Frame>
