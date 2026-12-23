<Frame name="Giveaway" w={1080} h={1080} flex="col" p={64} gap={32} bg="#23121B">
  <Frame name="Header" w="fill" h="hug" flex="col" gap={10}>
    <Text name="Kicker?" w="fill" size={42} font="Caveat" weight={700} color="#FFB703">Weekend giveaway</Text>
    <Text name="Headline" w="fill" size={72} font="Montserrat" weight={900} lineHeight="98%" color="#FFF8F1">Win a 4-piece stoneware set</Text>
    <Text name="Value" w="fill" size={28} font="Inter" weight={500} color="#F3D5DE">Hand-thrown in Bristol · worth £95</Text>
  </Frame>
  <Frame name="Showcase ⇄" w="fill" h="fill" flex="row" gap={32}>
    <Rectangle name="Prize photo?" w="fill" h="fill" rounded={28} bg={linearGradient([['#F3B49F', 0], ['#E79BB2', 0.52], ['#F7DCAC', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
    <Frame name="How to enter" w="fill" h="fill" flex="col" p={32} gap={18} rounded={28} bg="#FFF8F1" justify="center">
      <Text name="Steps title?" w="fill" size={30} font="Montserrat" weight={800} color="#23121B">How to enter</Text>
      <Frame name="Step 1" w="fill" h="hug" flex="row" gap={16} items="center">
        <Frame name="Step 1 badge" w={38} h={38} flex="col" rounded={999} bg="#C83E2B" justify="center" items="center">
          <Text name="Step 1 num" size={22} font="Montserrat" weight={800} color="#FFF8F1" textAlign="center">1</Text>
        </Frame>
        <Text name="Step 1 text" w="fill" size={25} font="Inter" weight={600} color="#23121B">Follow @kiln-and-clay</Text>
      </Frame>
      <Frame name="Step 2" w="fill" h="hug" flex="row" gap={16} items="center">
        <Frame name="Step 2 badge" w={38} h={38} flex="col" rounded={999} bg="#C83E2B" justify="center" items="center">
          <Text name="Step 2 num" size={22} font="Montserrat" weight={800} color="#FFF8F1" textAlign="center">2</Text>
        </Frame>
        <Text name="Step 2 text" w="fill" size={25} font="Inter" weight={600} color="#23121B">Like and save this post</Text>
      </Frame>
      <Frame name="Step 3" w="fill" h="hug" flex="row" gap={16} items="center">
        <Frame name="Step 3 badge" w={38} h={38} flex="col" rounded={999} bg="#C83E2B" justify="center" items="center">
          <Text name="Step 3 num" size={22} font="Montserrat" weight={800} color="#FFF8F1" textAlign="center">3</Text>
        </Frame>
        <Text name="Step 3 text" w="fill" size={25} font="Inter" weight={600} color="#23121B">Tag a friend below</Text>
      </Frame>
      <Rectangle name="Bonus rule?" w="fill" h={2} bg="#EBD8CF" />
      <Text name="Bonus?" w="fill" size={21} font="Inter" weight={500} color="#5C2A35">Share to your story for a bonus entry.</Text>
    </Frame>
  </Frame>
  <Frame name="Deadline" w="fill" h="hug" flex="row" justify="between" items="center" px={32} py={20} rounded={18} bg="#381D2B">
    <Text name="Closes" size={24} font="Inter" weight={600} color="#FFF8F1">Closes Sunday, 13 June at 8 pm</Text>
    <Text name="Handle?" size={24} font="Montserrat" weight={800} color="#FFB703">@kiln-and-clay</Text>
  </Frame>
</Frame>
