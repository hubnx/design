<Frame name="Book club" w={816} h={1056} flex="row" bg="#FAF2DE" gap={10}>
  <Rectangle name="Book spine?" w={30} h="fill" bg="#623048" />
  <Rectangle name="Spine rule?" w={4} h="fill" bg="#B58752" />
  <Frame name="Reading ⇄" w="fill" h="fill" flex="col" px={54} py={32} gap={24}>
    <Frame name="Selection" w="fill" h="fill" flex="col" gap={22} justify="center">
      <Frame name="Masthead" w="fill" h="hug" flex="row" items="center" gap={16}>
        <Text name="Club" w="fill" size={28} font="DM Sans" weight={700} letterSpacing="5%" color="#623048">ELM STREET BOOK CLUB</Text>
        <Vector name="Bookmark?" w={56} h={86} bg="#A33F35" d="M0 0H56V86L28 65L0 86Z" />
      </Frame>
      <Text name="Title" w="fill" size={116} lineHeight="109%" font="Playfair Display" weight={700} color="#352032">The Blue{"\n"}Castle</Text>
      <Text name="Author" w="fill" size={36} font="Playfair Display" weight={500} color="#623048">by L. M. Montgomery</Text>
    </Frame>
    <Frame name="Gathering" w="fill" h="fill" flex="col" justify="center" gap={22}>
      <Text name="Discussion prompt?" w="fill" size={30} font="DM Sans" weight={400} lineHeight="135%" color="#623048">What would you do if, like Valancy, you had just one year left to live?</Text>
      <Rectangle name="Rule?" w="fill" h={3} bg="#B58752" />
      <Frame name="Meeting" w="fill" h="hug" flex="col" gap={10}>
        <Text name="When" w="fill" size={40} font="Playfair Display" weight={700} color="#352032">Thursday, January 21 at 7 pm</Text>
        <Text name="Room" w="fill" size={27} font="DM Sans" weight={600} color="#352032">Elm Street Library, upstairs lounge</Text>
        <Text name="Address" w="fill" size={27} font="DM Sans" weight={400} color="#352032">28 Elm Street, Burlington</Text>
      </Frame>
      <Text name="Entry" w="fill" size={28} font="DM Sans" weight={700} color="#953A31">Free to join · Just drop in</Text>
    </Frame>
  </Frame>
</Frame>
